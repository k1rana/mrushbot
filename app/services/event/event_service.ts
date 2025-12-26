import { BrowserContext } from 'playwright'
import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import ChristmasCollectionService from './christmas_collection_service.js'
import ChristmasQuizService from './christmas_quiz_service.js'
import { hasBattlePass } from '#types/interfaces/has_battle_pass'

/**
 * Main Event Service - orchestrates all game event automations.
 * This is the entry point for event automation, similar to SmartUpgradeService.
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
   * Checks each registered event for availability and runs if active.
   */
  async run(context: BrowserContext): Promise<void> {
    const events = [this.christmasCollection, this.christmasQuiz]

    logger.info(`[EventService] Checking ${events.length} registered event(s)...`)

    const page = await context.newPage()

    try {
      for (const event of events) {
        const isAvailable = await event.isAvailable(page)

        if (!isAvailable) {
          logger.info(`[EventService] ${event.eventPath} not active, skipping`)
          continue
        }

        logger.info(`[EventService] Running: ${event.eventPath}`)
        await event.run(context)

        if (hasBattlePass(event)) {
          const claimed = await event.claimBattlePassRewards(page)
          logger.info(`[EventService] ${event.eventPath} battle pass: ${claimed} rewards claimed`)
        }
      }

      logger.info(`[EventService] All events processed`)
    } finally {
      await page.close()
    }
  }
}
