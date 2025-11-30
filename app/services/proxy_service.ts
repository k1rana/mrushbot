import { ProxyDriver, ProxyConfig } from '#types/proxy'
import { proxyConfig } from '#config/proxy'
import StaticProxyDriver from './proxy/drivers/static_driver.js'
import logger from '@adonisjs/core/services/logger'
import cache from '@adonisjs/cache/services/main'
import { request } from 'playwright'

export default class ProxyService {
    private driver: ProxyDriver

    constructor() {
        // Initialize driver based on config
        switch (proxyConfig.driver) {
            case 'static':
            default:
                this.driver = new StaticProxyDriver()
                break
        }
    }

    /**
     * Get a working proxy, handling rotation and validation.
     */
    async getProxy(): Promise<ProxyConfig | undefined> {
        if (!proxyConfig.enabled) {
            return undefined
        }

        const allProxies = await this.driver.getProxies()
        if (allProxies.length === 0) {
            logger.warn('Proxy enabled but no proxies found in driver.')
            return undefined
        }

        // 1. Filter out blacklisted proxies
        const availableProxies = await this.filterBlacklisted(allProxies)

        if (availableProxies.length === 0) {
            logger.warn('All proxies are currently blacklisted.')
            return undefined
        }

        // 2. Determine candidates based on rotation strategy
        let candidates: ProxyConfig[]
        // Default threshold to 5 if not set
        const threshold = proxyConfig.rotation.threshold
        const useStrictRotation = availableProxies.length >= threshold

        if (useStrictRotation) {
            // Strict Rotation: Filter out used proxies
            candidates = await this.filterUsed(availableProxies)

            // If all available proxies have been used, reset the cycle
            if (candidates.length === 0) {
                logger.info('All proxies used. Resetting rotation cycle.')
                await this.resetUsedProxies()
                candidates = availableProxies
            }
        } else {
            // Random Strategy: Use all available proxies
            candidates = [...availableProxies]
        }

        // Shuffle candidates to ensure randomness (Fisher-Yates shuffle)
        for (let i = candidates.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
        }

        // 3. Pick a candidate and validate
        // We try candidates one by one until we find a working one
        for (const proxy of candidates) {
            const isValid = await this.checkProxy(proxy)

            if (isValid) {
                if (useStrictRotation) {
                    await this.markAsUsed(proxy)
                }
                return proxy
            } else {
                await this.blacklistProxy(proxy)
                // Loop continues to next candidate
            }
        }

        logger.error('No working proxies found after checking candidates.')
        return undefined
    }

    /**
     * Validate a proxy by making a request
     */
    private async checkProxy(proxy: ProxyConfig): Promise<boolean> {
        logger.debug(`Validating proxy: ${proxy.server}`)

        try {
            const context = await request.newContext({
                proxy: {
                    server: proxy.server,
                    username: proxy.username,
                    password: proxy.password,
                },
                ignoreHTTPSErrors: true,
            })

            const response = await context.get(proxyConfig.validation.url, {
                timeout: proxyConfig.validation.timeout,
            })

            const isOk = response.ok()
            await context.dispose()

            if (isOk) {
                logger.debug(`Proxy valid: ${proxy.server}`)
                return true
            } else {
                logger.debug(`Proxy validation failed (status ${response.status()}): ${proxy.server}`)
                return false
            }
        } catch (error) {
            logger.debug(`Proxy connection failed: ${proxy.server} - ${error.message}`)
            return false
        }
    }

    private async filterBlacklisted(proxies: ProxyConfig[]): Promise<ProxyConfig[]> {
        const validProxies: ProxyConfig[] = []
        for (const proxy of proxies) {
            const key = `proxy_blacklist:${this.getProxyKey(proxy)}`
            if (!await cache.has({ key })) {
                validProxies.push(proxy)
            }
        }
        return validProxies
    }

    private async blacklistProxy(proxy: ProxyConfig) {
        const key = `proxy_blacklist:${this.getProxyKey(proxy)}`
        logger.info(`Blacklisting proxy: ${proxy.server}`)
        await cache.set({ key, value: 'blacklisted', ttl: `${proxyConfig.rotation.blacklistDuration}m` })
    }

    private async filterUsed(proxies: ProxyConfig[]): Promise<ProxyConfig[]> {
        const usedList = await cache.get<string[]>({ key: 'proxy_rotation_used' }) || []
        const usedSet = new Set(usedList)

        return proxies.filter(p => !usedSet.has(this.getProxyKey(p)))
    }

    private async markAsUsed(proxy: ProxyConfig) {
        const usedList = await cache.get<string[]>({ key: 'proxy_rotation_used' }) || []
        usedList.push(this.getProxyKey(proxy))
        // Keep the used list for a long time, or until reset
        await cache.set({ key: 'proxy_rotation_used', value: usedList })
    }

    private async resetUsedProxies() {
        await cache.delete({ key: 'proxy_rotation_used' })
    }

    private getProxyKey(proxy: ProxyConfig): string {
        return `${proxy.server}-${proxy.username || ''}`
    }
}
