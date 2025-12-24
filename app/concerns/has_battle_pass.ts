import { type Page } from 'playwright'
import logger from '@adonisjs/core/services/logger'

/**
 * HasBattlePass mixin - adds battle pass reward claiming capability to events.
 *
 * Usage with compose:
 * ```typescript
 * import { compose } from '@adonisjs/core/helpers'
 * class MyEvent extends compose(BaseEventService, HasBattlePass) { ... }
 * ```
 */
export function HasBattlePass<T extends new (...args: any[]) => { eventPath: string }>(
  superclass: T
) {
  return class extends superclass {
    /**
     * Claim all available battle pass rewards.
     * Navigates to /{eventPath}/battlePass and clicks all "Receive" buttons.
     * @returns Number of rewards claimed
     */
    async claimBattlePassRewards(page: Page): Promise<number> {
      const battlePassUrl = `https://mrush.net/${this.eventPath}/battlePass`
      let claimedCount = 0
      let currentPage = 1

      logger.info(`[BattlePass] Navigating to ${battlePassUrl}`)
      await page.goto(battlePassUrl)
      await page.waitForLoadState('domcontentloaded')

      // Loop through all pages of battle pass rewards
      while (true) {
        // Find all "Receive" buttons (claimable rewards)
        const receiveButtons = await page.locator('a.ubtn.green_no:has-text("Receive")').all()

        if (receiveButtons.length > 0) {
          for (const button of receiveButtons) {
            const isVisible = await button.isVisible()
            if (isVisible) {
              await button.click()
              claimedCount++
              logger.info(`[BattlePass] Claimed reward #${claimedCount}`)
              await page.waitForLoadState('domcontentloaded')
            }
          }
        }

        // Check for next page
        const nextPageLink = page.locator(`a.pag:has-text("${currentPage + 1}")`).first()
        if (await nextPageLink.isVisible()) {
          await nextPageLink.click()
          await page.waitForLoadState('domcontentloaded')
          currentPage++
          logger.info(`[BattlePass] Moving to page ${currentPage}`)
        } else {
          break
        }
      }

      logger.info(`[BattlePass] Total rewards claimed: ${claimedCount}`)
      return claimedCount
    }
  }
}
