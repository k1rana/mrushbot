import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Proxy from '#models/proxy'

export default class ProxyDelete extends BaseCommand {
    static commandName = 'proxy:delete'
    static description = 'Delete one or multiple proxies from the database'

    static options: CommandOptions = {
        startApp: true
    }

    async run() {
        try {
            // Load proxies in chunks
            let page = 1
            const perPage = 50
            let allProxies: Proxy[] = []
            let hasMore = true

            this.logger.info('Loading proxies...')

            while (hasMore) {
                const proxies = await Proxy.query()
                    .orderBy('created_at', 'desc')
                    .paginate(page, perPage)

                allProxies.push(...proxies.all())
                hasMore = proxies.hasMorePages
                page++
            }

            if (allProxies.length === 0) {
                this.logger.warning('No proxies found in database')
                return
            }

            const selectedIds = await this.prompt.multiple(
                'Select one or more proxies to delete',
                allProxies.map((proxy) => ({
                    name: proxy.id.toString(),
                    hint: `${proxy.scheme}://${proxy.host}:${proxy.port}${proxy.username ? ` (${proxy.username})` : ''}`,
                }))
            )

            if (selectedIds.length < 1) {
                this.logger.error('No proxy was selected')
                return
            }

            const spinner = this.logger.await('Deleting selected proxies')
            spinner.start()

            await Proxy.query().whereIn('id', selectedIds).delete()

            spinner.stop()

            this.logger.success(`Successfully deleted ${selectedIds.length} proxy(ies)`)
        } catch (error) {
            this.logger.error(`Failed to delete proxies: ${error.message}`)
        }
    }
}
