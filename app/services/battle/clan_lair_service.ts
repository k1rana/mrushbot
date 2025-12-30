import { BrowserContext } from 'playwright'
import config from '@adonisjs/core/services/config'
import TimerParserService from '#services/utils/timer_parser'
import { userLogger } from '#services/utils/user_logger'

/**
 * Clan Lair Service - Dragon's Cave battle automation
 *
 * Handles clan dragon battles (Green Dragon, Diamond Dragon, etc.)
 * Similar to LairService but for clan-based dragon events.
 */
export default class ClanLairService {
  async run(browserContext: BrowserContext): Promise<void> {
    const page = await browserContext.newPage()
    const timerParser = new TimerParserService()
    const cooldownThreshold = config.get<number>('automation.mainBattle.cooldownWait', 120)

    try {
      await page.goto('https://mrush.net/clan_lair')
      await page.waitForLoadState('domcontentloaded')

      // Check if still on clan_lair page (not redirected away)
      const currentUrl = page.url()
      if (!currentUrl.includes('clan_lair')) {
        userLogger.info(page, '[ClanLair] Not available (no clan or event not open)')
        return
      }

      // Check for restricted state (7-day clan membership requirement)
      const restrictedText = page.locator('span.lose', { hasText: 'at least 7 days' })
      if (await restrictedText.isVisible()) {
        const text = await restrictedText.innerText()
        userLogger.warn(page, `[ClanLair] Restricted: ${text.replace(/\n/g, ' ').trim()}`)
        return
      }

      let attackCount = 0

      while (true) {
        let actionTaken = false

        // Find Attack buttons (both link and input variants)
        const attackElements = await page
          .locator('a.ubtn:has-text("Attack"), input[value="Attack"]')
          .all()

        for (const element of attackElements) {
          const isVisible = await element.isVisible()

          if (isVisible) {
            const boundingBox = await element.boundingBox()

            // Honeypot detection: check if element is in valid viewport position
            if (
              boundingBox &&
              boundingBox.x >= 0 &&
              boundingBox.y >= 0 &&
              boundingBox.width > 0 &&
              boundingBox.height > 0
            ) {
              attackCount++
              userLogger.info(page, `[ClanLair] Attacking dragon #${attackCount}...`)
              await element.click()
              await page.waitForLoadState('domcontentloaded')
              actionTaken = true
              break
            }
          }
        }

        if (actionTaken) continue

        // Check for retreat/done state
        const retreatNotice = page.locator('div.nr', { hasText: 'You retreated' })
        if (await retreatNotice.isVisible()) {
          userLogger.info(page, `[ClanLair] Completed - retreated after ${attackCount} attacks`)
          break
        }

        // Check for "To the Main Page" button (battle completely done)
        const mainPageButton = page.locator('a.ubtn:has-text("To the Main Page")')
        if (await mainPageButton.isVisible()) {
          userLogger.info(
            page,
            `[ClanLair] Completed - returned to main page after ${attackCount} attacks`
          )
          break
        }

        // Check for Cooldown
        const cooldownEl = page.locator('div', { hasText: 'Come back in' }).first()
        if (await cooldownEl.isVisible()) {
          const text = await cooldownEl.innerText()
          const match = text.match(/Come back in\s*([\d\w\s]+)/i)

          if (match) {
            const cooldownSeconds = timerParser.parseToSeconds(match[1])
            userLogger.info(
              page,
              `[ClanLair] Cooldown: ${match[1].replace(/\n/g, ' ').trim()} (${cooldownSeconds}s)`
            )

            if (cooldownSeconds <= cooldownThreshold) {
              userLogger.info(
                page,
                `[ClanLair] Waiting for cooldown (${cooldownThreshold}s threshold)...`
              )
              await page.waitForTimeout(cooldownSeconds * 1000 + 5000)
              await page.reload()
              continue
            }
          }
          break
        }

        // No more actions available
        userLogger.info(page, `[ClanLair] No targets found. Total attacks: ${attackCount}`)
        break
      }
    } catch (error) {
      userLogger.error(page, `[ClanLair] Error: ${error}`)
    } finally {
      await page.close()
    }
  }
}
