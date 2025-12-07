import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Proxy from '#models/proxy'

export default class ProxyList extends BaseCommand {
    static commandName = 'proxy:list'
    static description = 'List all proxies in the database'

    static options: CommandOptions = {
        startApp: true
    }

    @flags.boolean({ description: 'Show inactive proxies', default: false })
    declare showInactive: boolean

    @flags.boolean({ description: 'Show only inactive proxies', default: false })
    declare onlyInactive: boolean

    @flags.boolean({ description: 'Interactive mode to toggle proxy status', default: false })
    declare interactive: boolean

    async run() {
        try {
            // Load proxies in chunks
            let page = 1
            const perPage = 50
            let allProxies: Proxy[] = []
            let hasMore = true

            this.logger.info('Loading proxies...')

            while (hasMore) {
                let query = Proxy.query().orderBy('created_at', 'desc')

                if (this.onlyInactive) {
                    query = query.where('is_active', false)
                } else if (!this.showInactive) {
                    query = query.where('is_active', true)
                }

                const proxies = await query.paginate(page, perPage)
                allProxies.push(...proxies.all())
                hasMore = proxies.hasMorePages
                page++
            }

            if (allProxies.length === 0) {
                this.logger.info('No proxies found')
                return
            }

            if (this.interactive) {
                // Interactive mode - show selection to activate/deactivate
                const action = await this.prompt.choice(
                    'What would you like to do?',
                    ['activate', 'deactivate', 'view_only'],
                    { default: 'view_only' }
                )

                if (action === 'view_only') {
                    this.displayProxies(allProxies)
                    return
                }

                const selectedIds = await this.prompt.multiple(
                    `Select proxies to ${action}`,
                    allProxies.map((proxy) => ({
                        name: proxy.id.toString(),
                        hint: `${this.getStatusBadge(proxy)} ${proxy.scheme}://${proxy.host}:${proxy.port}${proxy.username ? ` (${proxy.username})` : ''}`,
                    }))
                )

                if (selectedIds.length < 1) {
                    this.logger.error('No proxy was selected')
                    return
                }

                const spinner = this.logger.await(
                    `${action === 'activate' ? 'Activating' : 'Deactivating'} selected proxies`
                )
                spinner.start()

                await Proxy.query()
                    .whereIn('id', selectedIds.map((id) => parseInt(id)))
                    .update({ is_active: action === 'activate' })

                spinner.stop()

                this.logger.success(
                    `Successfully ${action === 'activate' ? 'activated' : 'deactivated'} ${selectedIds.length} proxy(ies)`
                )
            } else {
                // View only mode
                this.displayProxies(allProxies)
            }
        } catch (error) {
            this.logger.error(`Failed to list proxies: ${error.message}`)
        }
    }

    private displayProxies(proxies: Proxy[]) {
        this.logger.info(`Found ${proxies.length} proxy(ies):\n`)

        proxies.forEach((proxy) => {
            const status = this.getStatusBadge(proxy)
            const auth = proxy.username ? ` (auth: ${proxy.username})` : ''

            this.logger.info(
                `[${proxy.id}] ${proxy.scheme}://${proxy.host}:${proxy.port}${auth} - ${status}`
            )
        })
    }

    private getStatusBadge(proxy: Proxy): string {
        return proxy.isActive ? this.colors.green('Active') : this.colors.red('Inactive')
    }
}
