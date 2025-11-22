import { PlaywrightService } from '#services/playwright_service'
import type { ApplicationService } from '@adonisjs/core/types'

export default class PlaywrightProvider {
  constructor(protected app: ApplicationService) { }

  register() {
    // Bind Service sebagai Singleton agar data activeSessions (Map) terjaga
    this.app.container.singleton(PlaywrightService, () => {
      return new PlaywrightService()
    })
  }

  async shutdown() {
    const service = await this.app.container.make(PlaywrightService)
    await service.shutdown()
  }
}