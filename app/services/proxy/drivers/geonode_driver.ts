import { ProxyDriver, ProxyConfig } from '#types/proxy'
import { proxyConfig } from '#config/proxy'
import cache from '@adonisjs/cache/services/main'
import logger from '@adonisjs/core/services/logger'

interface GeonodeProxyItem {
    _id: string
    ip: string
    port: string
    protocols: string[]
    anonymityLevel: 'elite' | 'transparent' | 'anonymous'
    country: string
    speed: number
    upTime: number
    lastChecked: number
}

interface GeonodeResponse {
    data: GeonodeProxyItem[]
    total: number
    page: number
    limit: number
}

export default class GeonodeDriver implements ProxyDriver {
    async getProxies(): Promise<ProxyConfig[]> {
        const config = proxyConfig.drivers.geonode
        const cacheKey = 'proxy_driver_geonode_list'

        // Try to get from cache
        const cachedList = await cache.get<ProxyConfig[]>({ key: cacheKey })
        if (cachedList) {
            logger.debug('Loaded proxies from Geonode driver cache')
            return cachedList
        }

        logger.info('Fetching proxies from Geonode...')
        try {
            // Build URL with query parameters
            const url = new URL(config.url)

            // Set required parameters
            url.searchParams.set('google', config.google.toString())
            url.searchParams.set('limit', config.limit.toString())
            url.searchParams.set('page', config.page.toString())
            url.searchParams.set('sort_by', config.sortBy)
            url.searchParams.set('sort_type', config.sortType)

            // Set speed (default to fast for better performance)
            url.searchParams.set('speed', config.speed)

            // Set uptime threshold
            url.searchParams.set('upTime', config.uptime.toString())

            // Optional parameters
            if (config.country) {
                url.searchParams.set('country', config.country)
            }
            if (config.anonymity) {
                url.searchParams.set('anonymityLevel', config.anonymity)
            }

            // Apply protocol filters from proxyConfig.filters
            const { only, except } = proxyConfig.filters

            // Geonode uses 'protocols' parameter with comma-separated values
            // Map common names to Geonode API protocol names
            const protocolMap: Record<string, string> = {
                'http': 'http',
                'https': 'https',
                'socks4': 'socks4',
                'socks5': 'socks5',
            }

            let protocols: string[] = []

            if (only.length > 0) {
                // Use only specified protocols
                protocols = only.map(p => protocolMap[p] || p).filter(Boolean)
            } else if (except.length > 0) {
                // Use all protocols except specified ones
                const allProtocols = ['http', 'https', 'socks4', 'socks5']
                protocols = allProtocols.filter(p => !except.includes(p))
            }

            // If protocols filter is set, add to query
            if (protocols.length > 0) {
                url.searchParams.set('protocols', protocols.join(','))
            }

            logger.debug(`Geonode URL: ${url.toString()}`)
            const response = await fetch(url.toString())
            if (!response.ok) {
                throw new Error(`Failed to fetch proxies: ${response.statusText}`)
            }

            const json: GeonodeResponse = await response.json()

            const proxies: ProxyConfig[] = json.data.map((item): ProxyConfig | null => {
                try {
                    // Use the first protocol in the list
                    const protocol = item.protocols[0]

                    return {
                        server: `${protocol}://${item.ip}:${item.port}`,
                    }
                } catch (e) {
                    logger.debug(`Failed to parse Geonode proxy item: ${e.message}`)
                    return null
                }
            }).filter((p): p is ProxyConfig => p !== null)

            logger.info(`Fetched ${proxies.length} proxies from Geonode (total available: ${json.total})`)

            // Cache the result
            await cache.set({
                key: cacheKey,
                value: proxies,
                ttl: `${config.cacheDuration}m`
            })

            return proxies

        } catch (error) {
            logger.error(`Error fetching proxies from Geonode: ${error.message}`)
            return []
        }
    }
}
