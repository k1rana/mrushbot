import { BaseCommand, args, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Proxy from '#models/proxy'

export default class ProxyToggle extends BaseCommand {
    static commandName = 'proxy:toggle'
    static description = 'Toggle proxy active status'

    static options: CommandOptions = {}

    @args.string({ description: 'Proxy ID to toggle' })
    declare id: string

    @flags.boolean({ description: 'Set proxy as active' })
    declare active?: boolean

    @flags.boolean({ description: 'Set proxy as inactive' })
    declare inactive?: boolean

    async run() {
        const proxyId = parseInt(this.id, 10)
        if (isNaN(proxyId)) {
            this.logger.error('Proxy ID must be a valid number')
            return
        }

        if (this.active && this.inactive) {
            this.logger.error('Cannot use both --active and --inactive flags')
            return
        }

        try {
            const proxy = await Proxy.find(proxyId)

            if (!proxy) {
                this.logger.error(`Proxy with ID ${proxyId} not found`)
                return
            }

            const proxyInfo = `${proxy.scheme}://${proxy.host}:${proxy.port}`

            if (this.active !== undefined) {
                proxy.isActive = this.active
            } else if (this.inactive !== undefined) {
                proxy.isActive = !this.inactive
            } else {
                // Toggle current status
                proxy.isActive = !proxy.isActive
            }

            await proxy.save()

            const status = proxy.isActive ? this.colors.green('Active') : this.colors.red('Inactive')
            this.logger.success(`Proxy status updated: ${proxyInfo} - ${status}`)
        } catch (error) {
            this.logger.error(`Failed to toggle proxy: ${error.message}`)
        }
    }
}
