import { BrowserContext } from 'playwright'
import logger from '@adonisjs/core/services/logger'
import config from '@adonisjs/core/services/config'
import TimerParserService from '#services/utils/timer_parser'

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
              logger.info('Lair: Attacking...')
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
          logger.info(`Lair Result: ${text.replace(/\n/g, ' ').trim()}`)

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
            logger.info(
              `Lair Cooldown: ${match[1].replace(/\n/g, ' ').trim()} (${cooldownSeconds}s)`
            )

            if (cooldownSeconds <= cooldownThreshold) {
              logger.info(`Cooldown under threshold (${cooldownThreshold}s), waiting...`)
              await page.waitForTimeout(cooldownSeconds * 1000 + 5000)
              await page.reload()
              continue
            }
          } else {
            logger.info(`Lair Cooldown: ${text.replace(/\n/g, ' ').trim()}`)
          }
          break
        }

        logger.info('Lair: No targets found.')
        break
      }
    } catch (error) {
      logger.error(`Error in LairService: ${error}`)
    } finally {
      await page.close()
    }
  }
}
