import { type BrowserContext, type Page } from 'playwright'
import { compose } from '@adonisjs/core/helpers'
import { userLogger } from '#services/utils/user_logger'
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
    userLogger.info(username, `[ChristmasCollection] Disabled coliseum quest limit`)
  }

  /**
   * Main automation flow for Christmas Collection event.
   */
  async run(browserContext: BrowserContext): Promise<void> {
    const page = await browserContext.newPage()

    try {
      // Check if event is available
      if (!(await this.isAvailable(page))) {
        userLogger.warn(page, '[ChristmasCollection] Event not available, skipping')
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

      userLogger.info(page, '[ChristmasCollection] Automation completed')
    } catch (error) {
      userLogger.error(page, `[ChristmasCollection] Error: ${error}`)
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
          userLogger.info(page, `[ChristmasCollection] Claimed task reward #${claimedCount}`)
          await page.waitForLoadState('domcontentloaded')
          break // Re-find buttons after page refresh
        }
      }

      const remainingButtons = await page.locator('a.ubtn.green:has-text("Collect reward")').all()
      if (remainingButtons.length === 0) {
        break
      }
    }

    userLogger.info(page, `[ChristmasCollection] Total task rewards: ${claimedCount}`)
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
      // Find any "Open chest" button
      // We'll check the href to ensure it's not a paid one (no 'forGold')
      const chestButton = page
        .locator('a.ubtn.chrcol:has-text("Open chest")') // Generic locator
        .first()

      if (await chestButton.isVisible()) {
        const href = await chestButton.getAttribute('href')

        // Strict check: Must exist and NOT contain 'forGold' parameter
        // Regex: /forGold/i matches 'forGold' case-insensitive
        const isGoldChest = href && /forGold/i.test(href)

        if (href && !isGoldChest) {
          await chestButton.click()
          openedCount++
          userLogger.info(page, `[ChristmasCollection] Opened free chest #${openedCount}`)

          // Wait for result
          await page.waitForLoadState('domcontentloaded')

          // Optional: Add small delay to prevent rate limits
          await page.waitForTimeout(500)
          continue
        } else if (isGoldChest) {
          userLogger.debug(page, '[ChristmasCollection] Found paid chest, stopping free chest loop')
          break
        }
      }

      break
    }

    if (openedCount > 0) {
      userLogger.info(page, `[ChristmasCollection] Total free chests: ${openedCount}`)
    } else {
      userLogger.info(page, '[ChristmasCollection] No free chests available')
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
          userLogger.info(page, `[ChristmasCollection] Claimed symbol task #${claimedCount}`)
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
      userLogger.info(page, `[ChristmasCollection] Total symbol tasks: ${claimedCount}`)
    }
    return claimedCount
  }
}
