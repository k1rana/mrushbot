import { ProxyDriver, ProxyConfig } from '#types/proxy'
import { proxyConfig } from '#config/proxy'
import cache from '@adonisjs/cache/services/main'
import logger from '@adonisjs/core/services/logger'

export default class ProxiflyDriver implements ProxyDriver {
    async getProxies(): Promise<ProxyConfig[]> {
        const config = proxyConfig.drivers.proxifly
        const cacheKey = 'proxy_driver_proxifly_list'

        // Try to get from cache
        const cachedList = await cache.get<ProxyConfig[]>({ key: cacheKey })
        if (cachedList) {
            logger.debug('Loaded proxies from Proxifly driver cache')
            return cachedList
        }

        logger.info('Fetching proxies from Proxifly...')
        try {
            const response = await fetch(config.url)
            if (!response.ok) {
                throw new Error(`Failed to fetch proxies: ${response.statusText}`)
            }

            const text = await response.text()
            const lines = text.split('\n').filter(line => line.trim() !== '')

            const proxies: ProxyConfig[] = lines.map((line): ProxyConfig | null => {
                try {
                    const url = new URL(line.trim())
                    const port = url.port ? `:${url.port}` : ''
                    return {
                        server: `${url.protocol}//${url.hostname}${port}`,
                        username: url.username ? decodeURIComponent(url.username) : undefined,
                        password: url.password ? decodeURIComponent(url.password) : undefined,
                    }
                } catch (e) {
                    return null
                }
            }).filter((p): p is ProxyConfig => p !== null)

            logger.info(`Fetched ${proxies.length} proxies from Proxifly`)

            // Cache the result
            await cache.set({
                key: cacheKey,
                value: proxies,
                ttl: `${config.cacheDuration}m`
            })

            return proxies

        } catch (error) {
            logger.error(`Error fetching proxies from Proxifly: ${error.message}`)
            return []
        }
    }
}
