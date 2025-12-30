import { BrowserContext } from 'playwright'
import config from '@adonisjs/core/services/config'
import TimerParserService from '#services/utils/timer_parser'
import { userLogger } from '#services/utils/user_logger'

export default class LairService {
  async run(browserContext: BrowserContext): Promise<void> {
    const page = await browserContext.newPage()
    const timerParser = new TimerParserService()
    const cooldownThreshold = config.get<number>('automation.mainBattle.cooldownWait', 120)

    try {
      await page.goto('https://mrush.net/lair')

      while (true) {
        let actionTaken = false
        const attackElements = await page
          .locator('a:has-text("Attack"), input[value="Attack"]')
          .all()

        for (const element of attackElements) {
          const isVisible = await element.isVisible()

          if (isVisible) {
            const boundingBox = await element.boundingBox()

            if (
              boundingBox &&
              boundingBox.x >= 0 &&
              boundingBox.y >= 0 &&
              boundingBox.width > 0 &&
              boundingBox.height > 0
            ) {
              userLogger.info(page, '[Lair] Attacking...')
              await element.click()
              await page.waitForLoadState('domcontentloaded')
              actionTaken = true
              break
            }
          }
        }

        if (actionTaken) continue

        // Check for result (Retreat/Reward)
        const resultEl = page.locator('div.nr.cntr.lyell', { hasText: 'Reward:' }).first()
        if (await resultEl.isVisible()) {
          const text = await resultEl.innerText()
          userLogger.info(page, `[Lair] Result: ${text.replace(/\n/g, ' ').trim()}`)

          await page.goto('https://mrush.net/lair')
          continue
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
              `[Lair] Cooldown: ${match[1].replace(/\n/g, ' ').trim()} (${cooldownSeconds}s)`
            )

            if (cooldownSeconds <= cooldownThreshold) {
              userLogger.info(
                page,
                `[Lair] Waiting for cooldown (${cooldownThreshold}s threshold)...`
              )
              await page.waitForTimeout(cooldownSeconds * 1000 + 5000)
              await page.reload()
              continue
            }
          } else {
            userLogger.info(page, `[Lair] Cooldown: ${text.replace(/\n/g, ' ').trim()}`)
          }
          break
        }

        userLogger.info(page, '[Lair] No targets found')
        break
      }
    } catch (error) {
      userLogger.error(page, `[Lair] Error: ${error}`)
    } finally {
      await page.close()
    }
  }
}
