import { BaseCommand, args, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Proxy from '#models/proxy'

export default class ProxyAdd extends BaseCommand {
    static commandName = 'proxy:add'
    static description = 'Add a new proxy to the database'

    static options: CommandOptions = {
        startApp: true
    }

    @args.string({ description: 'Proxy host (e.g., proxy.example.com)' })
    declare host: string

    @args.string({ description: 'Proxy port (e.g., 8080)' })
    declare port: string

    @flags.string({ description: 'Proxy scheme (http, https, socks5)', default: 'http' })
    declare scheme: string

    @flags.string({ description: 'Username for authentication' })
    declare username?: string

    @flags.string({ description: 'Password for authentication' })
    declare password?: string

    @flags.boolean({ description: 'Set proxy as inactive', default: false })
    declare inactive: boolean

    async run() {
        const portNumber = parseInt(this.port, 10)
        if (isNaN(portNumber)) {
            this.logger.error('Port must be a valid number')
            return
        }

        try {
            const proxy = await Proxy.create({
                host: this.host,
                port: portNumber,
                scheme: this.scheme,
                username: this.username,
                password: this.password,
                isActive: !this.inactive,
            })

            this.logger.success(`Proxy added successfully: ${proxy.scheme}://${proxy.host}:${proxy.port}`)
            this.logger.info(`Proxy ID: ${proxy.id}`)
        } catch (error) {
            this.logger.error(`Failed to add proxy: ${error.message}`)
        }
    }
}
