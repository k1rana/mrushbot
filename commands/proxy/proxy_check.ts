import { BaseCommand, args, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Proxy from '#models/proxy'
import ProxyService from '#services/core/proxy/proxy_service'
import ProxyParser from '#services/utils/proxy_parser'
import StaticProxyDriver from '#services/core/proxy/static_driver'
import DatabaseProxyDriver from '#services/core/proxy/database_driver'
import UrlDriver from '#services/core/proxy/url_driver'
import { ProxyConfig, ProxyDriver } from '#types/proxy'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'

interface CheckResult {
  proxy: ProxyConfig
  valid: boolean
  time: number
}

type DriverType = 'static' | 'database' | 'url'

export default class ProxyCheck extends BaseCommand {
  static commandName = 'proxy:check'
  static description = 'Check proxy validity using driver, custom URL, or file'

  static options: CommandOptions = {
    startApp: true,
  }

  @args.string({
    description: 'Custom URL or file path (overrides driver)',
    required: false,
  })
  declare source?: string

  @flags.string({
    description: 'Driver to use: static, database, url',
    default: 'url',
    alias: 'd',
  })
  declare driver: DriverType

  @flags.number({
    description: 'Number of concurrent workers',
    default: 10,
    alias: 'w',
  })
  declare workers: number

  @flags.boolean({
    description: 'Update database proxy status after check (only for database driver)',
    default: false,
    alias: 'u',
  })
  declare update: boolean

  @flags.number({
    description: 'Limit number of proxies to check (0 = no limit)',
    default: 0,
    alias: 'l',
  })
  declare limit: number

  @flags.string({
    description: 'Default scheme for proxies without scheme (for custom URL/file)',
    default: 'http',
  })
  declare defaultScheme: string

  private proxyService = new ProxyService()

  async run() {
    let proxies: ProxyConfig[]

    // Check if custom source is provided (URL or file)
    if (this.source) {
      if (this.source.startsWith('http://') || this.source.startsWith('https://')) {
        this.logger.info(`Fetching proxies from URL: ${this.source}`)
        proxies = await this.getProxiesFromUrl(this.source)
      } else {
        this.logger.info(`Reading proxies from file: ${this.source}`)
        proxies = await this.getProxiesFromFile(this.source)
      }
    } else {
      // Use driver
      const driver = this.getDriver()
      if (!driver) {
        this.logger.error(`Unknown driver: ${this.driver}`)
        return
      }

      this.logger.info(`Using driver: ${this.driver}`)
      proxies = await driver.getProxies()
    }

    if (proxies.length === 0) {
      this.logger.warning('No proxies found')
      return
    }

    // Apply limit if specified
    if (this.limit > 0 && proxies.length > this.limit) {
      proxies = proxies.slice(0, this.limit)
      this.logger.info(`Limited to ${this.limit} proxies`)
    }

    this.logger.info(`Checking ${proxies.length} proxies with ${this.workers} workers...`)

    // Run checks with worker pool
    const results = await this.checkProxiesWithWorkers(proxies)

    // Display results
    this.displayResults(results)

    // Update database if requested and using database driver
    if (this.update && this.driver === 'database' && !this.source) {
      await this.updateDatabase(results)
    }
  }

  private getDriver(): ProxyDriver | null {
    switch (this.driver) {
      case 'static':
        return new StaticProxyDriver()
      case 'database':
        return new DatabaseProxyDriver()
      case 'url':
        return new UrlDriver()
      default:
        return null
    }
  }

  private async getProxiesFromUrl(url: string): Promise<ProxyConfig[]> {
    try {
      const response = await fetch(url)
      if (!response.ok) {
        this.logger.error(`Failed to fetch URL: ${response.statusText}`)
        return []
      }

      const content = await response.text()
      return this.parseProxies(content)
    } catch (error) {
      this.logger.error(`Error fetching URL: ${error.message}`)
      return []
    }
  }

  private async getProxiesFromFile(path: string): Promise<ProxyConfig[]> {
    if (!existsSync(path)) {
      this.logger.error(`File not found: ${path}`)
      return []
    }

    try {
      const content = await readFile(path, 'utf-8')
      return this.parseProxies(content)
    } catch (error) {
      this.logger.error(`Error reading file: ${error.message}`)
      return []
    }
  }

  private parseProxies(content: string): ProxyConfig[] {
    const parsed = ProxyParser.parseFileContent(content, this.defaultScheme)

    this.logger.info(`Parsed ${parsed.length} proxies`)

    return parsed.map((p) => ({
      server: `${p.scheme}://${p.host}:${p.port}`,
      username: p.username,
      password: p.password,
    }))
  }

  private async checkProxiesWithWorkers(proxies: ProxyConfig[]): Promise<CheckResult[]> {
    const results: CheckResult[] = []
    let checked = 0
    const total = proxies.length

    // Process in batches based on worker count
    for (let i = 0; i < proxies.length; i += this.workers) {
      const batch = proxies.slice(i, i + this.workers)

      const batchResults = await Promise.all(
        batch.map(async (proxy): Promise<CheckResult> => {
          const start = Date.now()
          const valid = await this.proxyService.checkProxy(proxy)
          const time = Date.now() - start

          checked++
          const status = valid ? this.colors.green('✓') : this.colors.red('✗')
          const progress = `[${checked}/${total}]`
          this.logger.info(`${progress} ${status} ${proxy.server} (${time}ms)`)

          return { proxy, valid, time }
        })
      )

      results.push(...batchResults)
    }

    return results
  }

  private displayResults(results: CheckResult[]) {
    const valid = results.filter((r) => r.valid)
    const invalid = results.filter((r) => !r.valid)
    const avgTime =
      results.length > 0 ? results.reduce((sum, r) => sum + r.time, 0) / results.length : 0

    this.logger.info('')
    this.logger.info('═══════════════════════════════════════')
    this.logger.info('               RESULTS                 ')
    this.logger.info('═══════════════════════════════════════')
    this.logger.success(`Valid:   ${valid.length}`)
    this.logger.error(`Invalid: ${invalid.length}`)
    this.logger.info(`Total:   ${results.length}`)
    this.logger.info(`Avg Time: ${avgTime.toFixed(0)}ms`)
    this.logger.info('═══════════════════════════════════════')
  }

  private async updateDatabase(results: CheckResult[]) {
    this.logger.info('Updating database...')

    let updated = 0
    for (const result of results) {
      // Parse server to get host and port
      const url = new URL(result.proxy.server)
      const host = url.hostname
      const port = Number.parseInt(url.port) || 80

      const proxy = await Proxy.query()
        .where('host', host)
        .where('port', port)
        .if(result.proxy.username, (query) => query.where('username', result.proxy.username!))
        .first()

      if (proxy) {
        proxy.isActive = result.valid
        await proxy.save()
        updated++
      }
    }

    this.logger.success(`Updated ${updated} proxies in database`)
  }
}
