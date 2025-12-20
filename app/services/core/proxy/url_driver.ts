import { ProxyDriver, ProxyConfig } from '#types/proxy'
import { proxyConfig } from '#config/proxy'
import ProxyParser from '#services/utils/proxy_parser'
import cache from '@adonisjs/cache/services/main'
import logger from '@adonisjs/core/services/logger'
import { createHash } from 'node:crypto'

export default class UrlDriver implements ProxyDriver {
  async getProxies(): Promise<ProxyConfig[]> {
    const config = proxyConfig.drivers.url

    // Hash URLs to create unique cache key - invalidates when URLs change
    const urlsHash = createHash('md5').update(config.urls.join('|||')).digest('hex').slice(0, 8)
    const cacheKey = `proxy_driver_url_${urlsHash}`

    // Try to get from cache
    const cachedList = await cache.get<ProxyConfig[]>({ key: cacheKey })
    if (cachedList) {
      logger.debug(`Loaded proxies from URL driver cache (${urlsHash})`)
      return cachedList
    }

    const allProxies: ProxyConfig[] = []

    // Fetch from all URLs
    for (const url of config.urls) {
      logger.info(`Fetching proxies from URL: ${url}`)
      try {
        const response = await fetch(url)
        if (!response.ok) {
          logger.warn(`Failed to fetch proxies from ${url}: ${response.statusText}`)
          continue
        }

        const content = await response.text()

        // Use ProxyParser with auto-detect format (txt/csv)
        const parsedProxies = ProxyParser.parseFileContent(content, config.defaultScheme)

        // Convert ParsedProxy to ProxyConfig
        const proxies: ProxyConfig[] = parsedProxies.map((p) => ({
          server: `${p.scheme}://${p.host}:${p.port}`,
          username: p.username,
          password: p.password,
        }))

        logger.info(`Fetched ${proxies.length} proxies from ${url}`)
        allProxies.push(...proxies)
      } catch (error) {
        logger.error(`Error fetching proxies from ${url}: ${error.message}`)
      }
    }

    logger.info(`Total proxies from all URLs: ${allProxies.length}`)

    // Cache the result if we got any proxies
    if (allProxies.length > 0) {
      await cache.set({
        key: cacheKey,
        value: allProxies,
        ttl: `${config.cacheDuration}m`,
      })
    }

    return allProxies
  }
}
