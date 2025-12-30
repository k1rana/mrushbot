import { type BrowserContext } from 'playwright'
import logger from '@adonisjs/core/services/logger'
import config from '@adonisjs/core/services/config'
import TimerParserService from '#services/utils/timer_parser'

export default class ArenaService {
  async run(browserContext: BrowserContext): Promise<void> {
    const page = await browserContext.newPage()
    const timerParser = new TimerParserService()
    const cooldownThreshold = config.get<number>('automation.mainBattle.cooldownWait', 120)

    try {
      await page.goto('https://mrush.net/arena')
      let attackedCount = 0

      while (true) {
        const attackButtons = await page.locator('a:has-text("Attack")').all()

        let actionTaken = false

        if (attackButtons.length > 0) {
          for (const button of attackButtons) {
            const isVisible = await button.isVisible()

            if (isVisible) {
              const boundingBox = await button.boundingBox()

              if (
                boundingBox &&
                boundingBox.x >= 0 &&
                boundingBox.y >= 0 &&
                boundingBox.width > 0 &&
                boundingBox.height > 0
              ) {
                await button.click()
                attackedCount++
                logger.info(`Attacked arena enemy #${attackedCount}`)
                await page.waitForLoadState('domcontentloaded')
                actionTaken = true
                break
              }
            }
          }
        }

        if (!actionTaken) {
          const cooldownEl = page
            .locator('div.ml5.mt5.mb5.sh.small', { hasText: 'Come back in' })
            .first()

          if (await cooldownEl.isVisible()) {
            const text = await cooldownEl.innerText()
            const match = text.match(/Come back in\s*([\d\w\s]+?)\s*to continue/i)

            if (match) {
              const cooldownSeconds = timerParser.parseToSeconds(match[1])
              logger.info(
                `Cooldown active. Time remaining: ${match[1].replace(/\n/g, ' ').trim()} (${cooldownSeconds}s)`
              )

              if (cooldownSeconds <= cooldownThreshold) {
                logger.info(`Cooldown under threshold (${cooldownThreshold}s), waiting...`)
                await page.waitForTimeout(cooldownSeconds * 1000 + 5000) // +5s buffer
                await page.reload()
                continue
              }
            } else {
              logger.info('Cooldown active (time parse failed).')
            }
          } else {
            logger.info('No more targets.')
          }

          logger.info(`Total enemies attacked: ${attackedCount}`)
          break
        }
      }
    } catch (error) {
      console.error('Error in ArenaService:', error)
    } finally {
      page.close()
    }
  }
}
