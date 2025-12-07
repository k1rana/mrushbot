import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Proxy from '#models/proxy'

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

    async run() {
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

        const isActive = !this.inactive

        try {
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
        } catch (error) {
            this.logger.error(`Failed to add proxy: ${error.message}`)
        }
    }
}
