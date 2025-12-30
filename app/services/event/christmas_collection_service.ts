import { type BrowserContext, type Page } from 'playwright'
import { compose } from '@adonisjs/core/helpers'
import logger from '@adonisjs/core/services/logger'
import { type EventInterface } from '#types/interfaces/event_interface'
import { HasBattlePass } from '#concerns/has_battle_pass'
import BaseEventService from '#concerns/base_event_service'
import userConfig from '#services/core/user_config'

/**
 * Christmas Collection Event Service
 *
 * Automates:
 * - Claiming completed task rewards (main tasks)
 * - Opening eligible free chests
 * - Claiming symbol/puzzle task rewards
 * - Claiming battle pass rewards (via HasBattlePass mixin)
 */
export default class ChristmasCollectionService
  extends compose(BaseEventService, HasBattlePass)
  implements EventInterface
{
  override readonly eventPath = 'christmasCollection'

  /**
   * Prepare config for this event.
   * Disables coliseum quest limit when Christmas Collection is active.
   */
  async prepare(username: string): Promise<void> {
    await userConfig.set(username, 'coliseum.limitedByQuest', false)
    logger.info(`[ChristmasCollection] Disabled coliseum quest limit for ${username}`)
  }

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

      // 1. Claim completed main task rewards
      await this.claimTaskRewards(page)

      // 2. Open eligible free chests (loops until no more free chests)
      await this.openFreeChests(page)

      // 3. Claim symbol/puzzle task rewards
      await this.claimSymbolTaskRewards(page)

      // 4. Claim battle pass rewards (from mixin)
      await this.claimBattlePassRewards(page)

      logger.info(`[ChristmasCollection] Automation completed`)
    } catch (error) {
      logger.error(`[ChristmasCollection] Error: ${error}`)
    } finally {
      await page.close()
    }
  }

  /**
   * Claim all completed main task rewards.
   * Looks for "Collect reward" buttons on the main event page.
   */
  private async claimTaskRewards(page: Page): Promise<number> {
    let claimedCount = 0

    await page.goto(this.getEventUrl())
    await page.waitForLoadState('domcontentloaded')

    while (true) {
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

      const remainingButtons = await page.locator('a.ubtn.green:has-text("Collect reward")').all()
      if (remainingButtons.length === 0) {
        break
      }
    }

    logger.info(`[ChristmasCollection] Total task rewards claimed: ${claimedCount}`)
    return claimedCount
  }

  /**
   * Open free chests when available.
   * Only clicks "Open chest" button (NOT "Open chest for [gold]").
   * Loops until no more free chests available.
   */
  private async openFreeChests(page: Page): Promise<number> {
    let openedCount = 0

    await page.goto(this.getEventUrl())
    await page.waitForLoadState('domcontentloaded')

    while (true) {
      // Look for "Open chest" button that does NOT contain gold icon
      // Free chest: href="/christmasCollection/?buyChest" with text "Open chest" (no gold price)
      // Paid chest: href="/christmasCollection/?buyChest&forGold=1" with text "Open chest for [gold]199"
      const freeChestButton = page
        .locator('a.ubtn.chrcol[href="/christmasCollection/?buyChest"]:has-text("Open chest")')
        .first()

      if (await freeChestButton.isVisible()) {
        // Make sure it's not the gold version by checking href doesn't have forGold
        const href = await freeChestButton.getAttribute('href')
        if (href && !href.includes('forGold')) {
          await freeChestButton.click()
          openedCount++
          logger.info(`[ChristmasCollection] Opened free chest #${openedCount}`)
          await page.waitForLoadState('domcontentloaded')
          continue
        }
      }

      break
    }

    if (openedCount > 0) {
      logger.info(`[ChristmasCollection] Total free chests opened: ${openedCount}`)
    } else {
      logger.info(`[ChristmasCollection] No free chests available`)
    }
    return openedCount
  }

  /**
   * Claim symbol/puzzle task rewards from the symbols page.
   * URL: /christmasCollection/symbols
   */
  private async claimSymbolTaskRewards(page: Page): Promise<number> {
    let claimedCount = 0

    await page.goto(`${this.getEventUrl()}/symbols`)
    await page.waitForLoadState('domcontentloaded')

    while (true) {
      // Same selector as main tasks - "Collect reward" button
      const collectButtons = await page.locator('a.ubtn.green:has-text("Collect reward")').all()

      if (collectButtons.length === 0) {
        break
      }

      for (const button of collectButtons) {
        const isVisible = await button.isVisible()
        if (isVisible) {
          await button.click()
          claimedCount++
          logger.info(`[ChristmasCollection] Claimed symbol task reward #${claimedCount}`)
          await page.waitForLoadState('domcontentloaded')

          // After claim, there may be a "Great!" confirmation button, click it if present
          const greatButton = page.locator('a.ubtn.green:has-text("Great!")').first()
          if (await greatButton.isVisible()) {
            await greatButton.click()
            await page.waitForLoadState('domcontentloaded')
          }

          break // Re-find buttons after page refresh
        }
      }

      const remainingButtons = await page.locator('a.ubtn.green:has-text("Collect reward")').all()
      if (remainingButtons.length === 0) {
        break
      }
    }

    if (claimedCount > 0) {
      logger.info(`[ChristmasCollection] Total symbol task rewards claimed: ${claimedCount}`)
    }
    return claimedCount
  }
}
