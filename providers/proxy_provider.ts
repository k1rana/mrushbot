import type { ApplicationService } from '@adonisjs/core/types'
import ProxyService from '#services/proxy_service'

export default class ProxyProvider {
    constructor(protected app: ApplicationService) { }

    register() {
        this.app.container.singleton(ProxyService, () => {
            return new ProxyService()
        })
    }
}
