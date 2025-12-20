import PlaywrightService from '#services/core/playwright_service'
import ProxyService from '#services/core/proxy/proxy_service'
import type { ApplicationService } from '@adonisjs/core/types'

export default class PlaywrightProvider {
  constructor(protected app: ApplicationService) {}

  register() {
    // Bind Service sebagai Singleton agar data activeSessions (Map) terjaga
    this.app.container.singleton(PlaywrightService, async () => {
      const proxyService = await this.app.container.make(ProxyService)
      return new PlaywrightService(proxyService)
    })
  }

  async shutdown() {
    const service = await this.app.container.make(PlaywrightService)
    await service.shutdown()
    process.exit(0)
  }
}
