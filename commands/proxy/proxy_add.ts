import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Proxy from '#models/proxy'
import ProxyService from '#services/proxy_service'
import { inject } from '@adonisjs/core'

export default class ProxyAdd extends BaseCommand {
    static commandName = 'proxy:add'
    static description = 'Add a new proxy to the database'

    static options: CommandOptions = {
        startApp: true
    }

    @flags.string({ description: 'Proxy host' })
    declare host?: string

    @flags.string({ description: 'Proxy port' })
    declare port?: string

    @flags.string({ description: 'Proxy scheme (http, https, socks4, socks5)' })
    declare scheme?: string

    @flags.string({ description: 'Username for authentication' })
    declare username?: string

    @flags.string({ description: 'Password for authentication' })
    declare password?: string

    @flags.boolean({ description: 'Set proxy as inactive', default: false })
    declare inactive: boolean

    @flags.boolean({ description: 'Check proxy connection before saving', default: false })
    declare check: boolean

    @inject()
    async run(
        proxyService: ProxyService
    ) {
        // Get values from flags or prompt
        const host = this.host || await this.prompt.ask('Enter proxy host (e.g., proxy.example.com)')
        const portStr = this.port || await this.prompt.ask('Enter proxy port (e.g., 8080)')

        const portNumber = parseInt(portStr!, 10)
        if (isNaN(portNumber) || portNumber < 1 || portNumber > 65535) {
            this.logger.error('Port must be a valid number between 1 and 65535')
            return
        }

        const scheme = this.scheme || await this.prompt.choice(
            'Select proxy scheme',
            ['http', 'https', 'socks4', 'socks5'],
            { default: 'http' }
        )

        let username = this.username
        let password = this.password

        // Only prompt for auth if not provided via flags
        if (!username && !password) {
            const needsAuth = await this.prompt.confirm('Does this proxy require authentication?')
            if (needsAuth) {
                username = await this.prompt.ask('Enter username')
                password = await this.prompt.secure('Enter password')
            }
        }

        let isActive = !this.inactive

        try {
            // Check proxy connection if requested (before saving)
            const shouldCheck = this.check || await this.prompt.confirm('Do you want to test the proxy connection before saving?')

            if (shouldCheck) {
                this.logger.info('Testing proxy connection...')

                // Build proxy URL
                let proxyUrl = `${scheme}://`
                proxyUrl += `${host}:${portNumber}`

                const isValid = await proxyService.checkProxy({
                    server: proxyUrl,
                    password,
                    username
                })

                if (isValid) {
                    this.logger.success(`✓ Proxy is working!`)
                } else {
                    this.logger.error(`✗ Proxy test failed`)

                    const continueAnyway = await this.prompt.confirm('Continue saving this proxy anyway?')
                    if (!continueAnyway) {
                        this.logger.info('Proxy not saved')
                        return
                    }

                    // Save as inactive if test failed
                    isActive = false
                    this.logger.info('Proxy will be saved as inactive')
                }
            }

            // Use updateOrCreate: if proxy exists, update password
            // Unique key: host + port + scheme + username
            const searchPayload: Record<string, any> = {
                host: host!,
                port: portNumber,
                scheme: scheme!,
            }

            if (username) {
                searchPayload.username = username
            }

            const proxy = await Proxy.updateOrCreate(searchPayload, {
                host: host!,
                port: portNumber,
                scheme: scheme!,
                username,
                password,
                isActive,
            })

            this.logger.success(`Proxy saved successfully: ${proxy.scheme}://${proxy.host}:${proxy.port}`)
            this.logger.info(`Proxy ID: ${proxy.id}`)
            this.logger.info(`Status: ${proxy.isActive ? 'Active' : 'Inactive'}`)
        } catch (error) {
            this.logger.error(`Failed to add proxy: ${error.message}`)
        }
    }
}
