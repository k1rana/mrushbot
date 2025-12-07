import { ProxyDriver, ProxyConfig } from '#types/proxy'
import { proxyConfig } from '#config/proxy'
import StaticProxyDriver from './proxy/drivers/static_driver.js'
import ProxiflyDriver from './proxy/drivers/proxifly_driver.js'
import GeonodeDriver from './proxy/drivers/geonode_driver.js'
import DatabaseProxyDriver from './proxy/drivers/database_driver.js'
import logger from '@adonisjs/core/services/logger'
import cache from '@adonisjs/cache/services/main'
import { request } from 'playwright'

export default class ProxyService {
    private driver: ProxyDriver
    private proxyLock = new Map<string, Promise<boolean>>()

    constructor() {
        // Initialize driver based on config
        switch (proxyConfig.driver) {
            case 'proxifly':
                this.driver = new ProxiflyDriver()
                break
            case 'geonode':
                this.driver = new GeonodeDriver()
                break
            case 'database':
                this.driver = new DatabaseProxyDriver()
                break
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

        // 0. Filter by Scheme (Only/Except)
        const filteredProxies = this.filterByScheme(allProxies)
        if (filteredProxies.length === 0) {
            logger.warn('No proxies matched the scheme filter.')
            return undefined
        }

        // 1. Filter out blacklisted proxies
        const availableProxies = await this.filterBlacklisted(filteredProxies)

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

        // 3. Pick a candidate and validate (Optimized with Concurrency)
        const concurrency = proxyConfig.validation.concurrency || 10

        for (let i = 0; i < candidates.length; i += concurrency) {
            const batch = candidates.slice(i, i + concurrency)

            try {
                // Race for the first valid proxy in the batch
                // We wrap checkProxy to reject on failure so Promise.any works
                const validProxy = await Promise.any(batch.map(p => this.checkProxyOrReject(p, useStrictRotation)))

                if (useStrictRotation) {
                    await this.markAsUsed(validProxy)
                }
                return validProxy

            } catch (error) {
                // AggregateError: All promises rejected
                // This means all proxies in this batch failed and were blacklisted
                // Continue to next batch
                continue
            }
        }

        logger.error('No working proxies found after checking candidates.')
        return undefined
    }

    /**
     * Wrapper for checkProxy that rejects if invalid (for Promise.any)
     * and handles blacklisting internally with lock for strict rotation
     */
    private async checkProxyOrReject(proxy: ProxyConfig, useStrictRotation: boolean): Promise<ProxyConfig> {
        const proxyKey = this.getProxyKey(proxy)

        // Lock check: prevent race condition in strict rotation
        if (useStrictRotation) {
            const existingLock = this.proxyLock.get(proxyKey)
            if (existingLock) {
                // Another thread is checking this proxy, wait and reject
                await existingLock
                throw new Error('Proxy already being checked')
            }
        }

        // Create lock for this proxy
        const lockPromise = (async () => {
            try {
                const isValid = await this.checkProxy(proxy)
                if (isValid) {
                    return true
                } else {
                    await this.blacklistProxy(proxy)
                    throw new Error('Proxy failed validation')
                }
            } finally {
                this.proxyLock.delete(proxyKey)
            }
        })()

        if (useStrictRotation) {
            this.proxyLock.set(proxyKey, lockPromise)
        }

        await lockPromise
        return proxy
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
                ignoreHTTPSErrors: false, // Strict SSL check to avoid ERR_CERT_AUTHORITY_INVALID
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

    private filterByScheme(proxies: ProxyConfig[]): ProxyConfig[] {
        const { only, except } = proxyConfig.filters

        return proxies.filter(proxy => {
            // Extract scheme from server URL (e.g., "http://..." -> "http")
            // We assume server string starts with scheme
            const match = proxy.server.match(/^([a-z0-9]+):\/\//i)
            if (!match) return false // Invalid proxy format, skip or keep? Let's skip invalid ones.

            const scheme = match[1].toLowerCase()

            // Check ONLY list
            if (only.length > 0 && !only.includes(scheme)) {
                return false
            }

            // Check EXCEPT list
            if (except.length > 0 && except.includes(scheme)) {
                return false
            }

            return true
        })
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
