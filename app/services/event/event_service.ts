import { BrowserContext, Page } from 'playwright'
import { inject } from '@adonisjs/core'
import { userLogger } from '#services/utils/user_logger'
import ChristmasCollectionService from './christmas_collection_service.js'
import ChristmasQuizService from './christmas_quiz_service.js'
import { hasBattlePass } from '#types/interfaces/has_battle_pass'
import { type EventInterface } from '#types/interfaces/event_interface'

/**
 * Main Event Service - orchestrates all game event automations.
 * This is the entry point for event automation, similar to SmartUpgradeService.
 *
 * Checks event availability from homepage menu instead of navigating to each event page.
 *
 * Usage in automation:run:
 * ```typescript
 * await this.eventService.run(context)
 * ```
 */
@inject()
export default class EventService {
  constructor(
    private readonly christmasCollection: ChristmasCollectionService,
    private readonly christmasQuiz: ChristmasQuizService
  ) {}

  /**
   * Run all available events.
   * Checks homepage menu for available event links and runs matching services.
   */
  async run(context: BrowserContext): Promise<void> {
    const events: EventInterface[] = [this.christmasCollection, this.christmasQuiz]

    userLogger.info(context, `[Event] Checking ${events.length} registered event(s)...`)

    const page = await context.newPage()

    try {
      // Get available events from homepage menu
      const availablePaths = await this.getAvailableEventsFromHomepage(page)
      userLogger.info(
        page,
        `[Event] Found ${availablePaths.length} event(s) on homepage: ${availablePaths.join(', ')}`
      )

      for (const event of events) {
        // Check if event path exists in homepage menu
        const isAvailable = availablePaths.includes(event.eventPath)

        if (!isAvailable) {
          userLogger.info(page, `[Event] ${event.eventPath} not on homepage, skipping`)
          continue
        }

        userLogger.info(page, `[Event] Running: ${event.eventPath}`)
        await event.run(context)

        if (hasBattlePass(event)) {
          const claimed = await event.claimBattlePassRewards(page)
          userLogger.info(
            page,
            `[Event] ${event.eventPath} battle pass: ${claimed} rewards claimed`
          )
        }
      }

      userLogger.info(page, '[Event] All events processed')
    } finally {
      await page.close()
    }
  }

  /**
   * Prepare all available events (call prepare hooks).
   * Should be called before automation tasks execute.
   */
  async prepareAll(context: BrowserContext): Promise<void> {
    const username = context.__ctxUser!
    const events: EventInterface[] = [this.christmasCollection, this.christmasQuiz]
    const page = await context.newPage()

    try {
      const availablePaths = await this.getAvailableEventsFromHomepage(page)

      for (const event of events) {
        if (availablePaths.includes(event.eventPath) && event.prepare) {
          userLogger.info(page, `[Event] Preparing: ${event.eventPath}`)
          await event.prepare(username)
        }
      }
    } finally {
      await page.close()
    }
  }

  /**
   * Extract available event paths from homepage menu.
   * Looks for event links in the menu section (between .hr_g dividers).
   */
  private async getAvailableEventsFromHomepage(page: Page): Promise<string[]> {
    await page.goto('https://mrush.net/')
    await page.waitForLoadState('domcontentloaded')

    // Get all menu button links (class="mbtn")
    const links = await page.locator('a.mbtn').all()
    const paths: string[] = []

    for (const link of links) {
      const href = await link.getAttribute('href')
      if (href) {
        // Extract path without query params (e.g., "/christmasCollection?r=417" -> "christmasCollection")
        const match = href.match(/^\/([^?/]+)/)
        if (match) {
          paths.push(match[1])
        }
      }
    }

    return [...new Set(paths)] // Remove duplicates
  }
}
