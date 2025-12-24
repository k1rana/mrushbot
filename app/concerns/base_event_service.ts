import { type Page } from 'playwright'
import logger from '@adonisjs/core/services/logger'

/**
 * Base class for event services - provides common functionality.
 * All event services should extend this class (via compose if using mixins).
 */
export default class BaseEventService {
  readonly eventPath: string = ''

  /**
   * Get full URL for the event
   */
  protected getEventUrl(): string {
    return `https://mrush.net/${this.eventPath}`
  }

  /**
   * Check if event is available by navigating to path.
   * If redirected to home page, event is not active.
   */
  async isAvailable(page: Page): Promise<boolean> {
    const eventUrl = this.getEventUrl()
    logger.info(`[Event] Checking availability: ${eventUrl}`)

    await page.goto(eventUrl)
    await page.waitForLoadState('domcontentloaded')

    const currentUrl = page.url()
    const isHome = currentUrl === 'https://mrush.net/' || currentUrl === 'https://mrush.net'

    if (isHome) {
      logger.info(`[Event] ${this.eventPath} is NOT available (redirected to home)`)
      return false
    }

    logger.info(`[Event] ${this.eventPath} is available`)
    return true
  }
}
