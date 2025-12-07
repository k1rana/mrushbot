import { BaseCommand, args, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Proxy from '#models/proxy'
import ProxyParser from '#services/utils/proxy_parser'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'

export default class ProxyImport extends BaseCommand {
    static commandName = 'proxy:import'
    static description = 'Import proxies from file or URL (auto-detect txt/csv format)'

    static options: CommandOptions = {
        startApp: true
    }

    @args.string({ description: 'File path or URL to import proxies from' })
    declare source: string

    @flags.boolean({ description: 'Skip validation and import all', default: false })
    declare skipValidation: boolean

    @flags.boolean({ description: 'Set imported proxies as inactive', default: false })
    declare inactive: boolean

    @flags.string({ description: 'Default scheme for proxies without scheme specified' })
    declare defaultScheme?: string

    async run() {
        try {
            // Ask for default scheme if not provided
            let defaultScheme = this.defaultScheme
            if (!defaultScheme) {
                defaultScheme = await this.prompt.choice(
                    'Select default scheme for proxies without scheme',
                    ['http', 'https', 'socks4', 'socks5'],
                    {
                        default: 'http',
                    }
                )
            }

            // Fetch content
            let content: string

            if (this.source.startsWith('http://') || this.source.startsWith('https://')) {
                this.logger.info(`Fetching proxies from URL: ${this.source}`)
                const response = await fetch(this.source)
                if (!response.ok) {
                    this.logger.error(`Failed to fetch URL: ${response.statusText}`)
                    return
                }
                content = await response.text()
            } else {
                if (!existsSync(this.source)) {
                    this.logger.error(`File not found: ${this.source}`)
                    return
                }
                this.logger.info(`Reading proxies from file: ${this.source}`)
                content = await readFile(this.source, 'utf-8')
            }

            // Parse content
            const proxies = ProxyParser.parseFileContent(content, defaultScheme)

            if (proxies.length === 0) {
                this.logger.warning('No valid proxies found in source')
                return
            }

            this.logger.info(`Found ${proxies.length} proxy(ies) to import`)

            // Import to database
            let imported = 0
            let skipped = 0

            for (const proxy of proxies) {
                try {
                    // Check for duplicates
                    const existing = await Proxy.query()
                        .where('host', proxy.host)
                        .where('port', proxy.port)
                        .where('scheme', proxy.scheme)
                        .first()

                    if (existing) {
                        skipped++
                        this.logger.debug(
                            `Skipping duplicate: ${proxy.scheme}://${proxy.host}:${proxy.port}`
                        )
                        continue
                    }

                    await Proxy.create({
                        host: proxy.host,
                        port: proxy.port,
                        scheme: proxy.scheme,
                        username: proxy.username,
                        password: proxy.password,
                        isActive: !this.inactive,
                    })

                    imported++
                    this.logger.debug(`Imported: ${proxy.scheme}://${proxy.host}:${proxy.port}`)
                } catch (error) {
                    this.logger.error(`Failed to import proxy: ${error.message}`)
                }
            }

            this.logger.success(`Import completed: ${imported} imported, ${skipped} skipped`)
        } catch (error) {
            this.logger.error(`Import failed: ${error.message}`)
        }
    }
}
