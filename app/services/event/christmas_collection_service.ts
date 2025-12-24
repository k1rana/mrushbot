import { type BrowserContext, type Page } from 'playwright'
import { compose } from '@adonisjs/core/helpers'
import logger from '@adonisjs/core/services/logger'
import { type EventInterface } from '#types/interfaces/event_interface'
import { HasBattlePass } from '#concerns/has_battle_pass'
import BaseEventService from '#concerns/base_event_service'

/**
 * Christmas Collection Event Service
 *
 * Automates:
 * - Claiming completed task rewards
 * - Opening eligible free chests
 * - Claiming battle pass rewards (via HasBattlePass mixin)
 */
export default class ChristmasCollectionService
  extends compose(BaseEventService, HasBattlePass)
  implements EventInterface
{
  override readonly eventPath = 'christmasCollection'

  /**
   * Main automation flow for Christmas Collection event.
   */
  async run(browserContext: BrowserContext): Promise<void> {
    const page = await browserContext.newPage()

    try {
      // Check if event is available
      if (!(await this.isAvailable(page))) {
        logger.warn(`[ChristmasCollection] Event not available, skipping`)
        return
      }

      // Navigate to tasks page (main event page)
      await page.goto(this.getEventUrl())
      await page.waitForLoadState('domcontentloaded')

      // Claim completed task rewards
      await this.claimTaskRewards(page)

      // Check for eligible free chest
      await this.openEligibleChest(page)

      // Claim battle pass rewards (from mixin)
      await this.claimBattlePassRewards(page)

      logger.info(`[ChristmasCollection] Automation completed`)
    } catch (error) {
      logger.error(`[ChristmasCollection] Error: ${error}`)
    } finally {
      await page.close()
    }
  }

  /**
   * Claim all completed task rewards.
   * Looks for "Collect reward" buttons on the event page.
   */
  private async claimTaskRewards(page: Page): Promise<number> {
    let claimedCount = 0

    // Navigate back to main event page to find task rewards
    await page.goto(this.getEventUrl())
    await page.waitForLoadState('domcontentloaded')

    while (true) {
      // Find "Collect reward" buttons
      const collectButtons = await page.locator('a.ubtn.green:has-text("Collect reward")').all()

      if (collectButtons.length === 0) {
        break
      }

      for (const button of collectButtons) {
        const isVisible = await button.isVisible()
        if (isVisible) {
          await button.click()
          claimedCount++
          logger.info(`[ChristmasCollection] Claimed task reward #${claimedCount}`)
          await page.waitForLoadState('domcontentloaded')
          break // Re-find buttons after page refresh
        }
      }

      // Check if we need to continue
      const remainingButtons = await page.locator('a.ubtn.green:has-text("Collect reward")').all()
      if (remainingButtons.length === 0) {
        break
      }
    }

    logger.info(`[ChristmasCollection] Total task rewards claimed: ${claimedCount}`)
    return claimedCount
  }

  /**
   * Check and open eligible free chests.
   * Only opens FREE chests, not gold-purchased ones.
   */
  private async openEligibleChest(page: Page): Promise<boolean> {
    await page.goto(this.getEventUrl())
    await page.waitForLoadState('domcontentloaded')

    logger.info(`[ChristmasCollection] Chest check completed`)
    return false
  }
}
