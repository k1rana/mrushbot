import { AvailabilityTaskFilter } from '#types/automation'
import { userLogger } from '#services/utils/user_logger'
import logger from '@adonisjs/core/services/logger'
import { BrowserContext, Page } from 'playwright'

export default class TaskService {
  async run(context: BrowserContext): Promise<void> {
    const page = await context.newPage()

    try {
      userLogger.info(page, '[Task] Starting story reward collection')
      await page.goto('https://mrush.net/task')
      await page.waitForLoadState('domcontentloaded')
      await this.collectTrophies(page)
      await this.collectAvailableRewards(page)

      userLogger.info(page, '[Task] Starting daily reward collection')
      await page.goto('https://mrush.net/task/daily')
      await page.waitForLoadState('domcontentloaded')
      await this.collectAvailableRewards(page)
    } catch (error) {
      userLogger.error(page, `[Task] Error: ${error}`)
    } finally {
      await page.close()
    }
  }

  private async collectTrophies(page: Page): Promise<void> {
    const trophyButton = page.locator('a.ubtn.green:has-text("Collect Trophies")')

    if (await trophyButton.isVisible()) {
      userLogger.info(page, '[Task] Trophy available! Collecting...')
      await trophyButton.click()
      await page.waitForLoadState('domcontentloaded')
      await page.waitForTimeout(500)
      userLogger.info(page, '[Task] Trophy collected')
    }
  }

  private async collectAvailableRewards(page: Page): Promise<void> {
    let collectedCount = 0

    while (true) {
      // Find all "Collect reward" buttons (both story and daily tasks)
      const rewardButtons = await page
        .locator('a[href*="/task/reward"], a[href*="/task/dailyReward"]', {
          hasText: 'Collect reward',
        })
        .all()

      if (rewardButtons.length === 0) {
        userLogger.info(page, `[Task] No more rewards. Total: ${collectedCount}`)
        break
      }

      // Click the first available reward button
      try {
        const firstButton = rewardButtons[0]
        await firstButton.click()
        collectedCount++
        userLogger.info(page, `[Task] Collected reward #${collectedCount}`)

        await page.waitForLoadState('domcontentloaded')
        await page.waitForTimeout(500)
      } catch (error) {
        logger.error(`[Task] Collect reward error: ${error}`)
        break
      }
    }
  }

  async checkDailyTask(filter: AvailabilityTaskFilter, page: Page): Promise<boolean> {
    try {
      if (!page.url().includes('/task/daily')) {
        await page.goto('https://mrush.net/task/daily')
        await page.waitForLoadState('domcontentloaded')
      }

      // Find all task containers
      const taskContainers = await page
        .locator('.bdr.cnr.bg_blue.mb10', {
          hasText: filter.hasTitle,
          // Filter to only tasks related to title
        })
        .all()

      // If no task containers found, skip (no JS loaded)
      if (taskContainers.length === 0) {
        return false
      }

      for (const container of taskContainers) {
        // Check if there's a cooldown message
        const cooldownElement = container.locator('.cntr .grey1.mb5.small')
        const cooldownCount = await cooldownElement.count()

        if (cooldownCount > 0) {
          // Task is on cooldown
          return false
        }

        // Check if there's a progress indicator (green2 class)
        const progressElement = container.locator('.green2')
        const progressCount = await progressElement.count()

        // Skip this container if no progress element exists
        if (progressCount === 0) {
          return false
        }

        const progressText = await progressElement.textContent()

        if (progressText) {
          // Parse progress text "Progress: 1 of 3"
          const match = progressText.match(/Progress:\s*(\d+)\s*of\s*(\d+)/)
          if (match) {
            const currentProgress = Number.parseInt(match[1], 10)
            const maxProgress = Number.parseInt(match[2], 10)

            // Check if the task requires exactly 3 actions and is not yet finished (0, 1, or 2)
            const isTargetTaskAvailable =
              maxProgress === filter.maxProgress && currentProgress < filter.maxProgress

            if (isTargetTaskAvailable) {
              return true
            }
          }
        }
      }

      // Task not found
      return false
    } catch (error) {
      throw error
    }
  }
}
