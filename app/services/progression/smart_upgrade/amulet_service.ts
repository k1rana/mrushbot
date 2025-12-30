import EfficiencyCalculator from '#services/utils/efficiency_calculator'
import ExtractorService from '#services/utils/extractor_service'
import { BaseSmartUpgrade } from '#types/interfaces/base_smart_upgrade'
import { AmuletInfo, type EfficiencyInfo } from '#types/smart_upgrade'
import { inject } from '@adonisjs/core'
import { userLogger } from '#services/utils/user_logger'
import { BrowserContext, Page } from 'playwright'

@inject()
export default class AmuletService implements BaseSmartUpgrade {
  constructor(
    private readonly efficiencyCalc: EfficiencyCalculator,
    private readonly extractorService: ExtractorService
  ) {}

  async upgrade(page: Page): Promise<void> {
    await page.goto('https://mrush.net/amulet')

    try {
      const upgradeButton = page.locator('a[href*="/amulet?upgrade=1"]').first()
      await upgradeButton.click()

      await upgradeButton.click()

      userLogger.info(page, 'Amulet upgraded successfully.')
    } catch (error) {
      userLogger.error(page, `Error upgrading amulet: ${error}`)
    }
  }

  async calculateEfficiencyRate(context: BrowserContext): Promise<EfficiencyInfo[]> {
    const page = await context.newPage()
    try {
      await page.goto('https://mrush.net/amulet')

      const { expBonusGain, price, silverBonusGain, statGain } = await this.extractAmuletInfo(page)

      const meta = await this.extractorService.extractMeta(page)

      const finalGain = statGain * 3 + expBonusGain / 4 + silverBonusGain / 4

      // Amulet price is always in gold
      const isExceedThreshold = this.efficiencyCalc.isExceedThreshold(0.35, meta.gold, price)

      const efficiencyRate = this.efficiencyCalc.calculate(
        finalGain,
        this.efficiencyCalc.calcGoldValue(meta.level, price)
      )

      return [
        {
          param: 'amulet',
          efficiencyRate,
          isExceedThreshold,
        },
      ]
    } catch (error) {
      userLogger.error(page, `Error calculating amulet efficiency: ${error}`)
      return []
    } finally {
      await page.close()
    }
  }

  private async extractAmuletInfo(page: Page): Promise<AmuletInfo> {
    // Find the amulet stats container
    const amuletContainer = page.locator('.bdr.bg_green').first()

    // Check if amulet exists
    const containerCount = await amuletContainer.count()
    if (containerCount === 0) throw new Error('Amulet container not found')

    // Extract current level (Quality: X of 85)
    const qualityText = await amuletContainer.locator('.lblue').textContent()
    const qualityMatch = qualityText?.match(/Quality:\s*(\d+)\s*of/)
    if (!qualityMatch) throw new Error('Amulet level container not found')
    const currentLevel = Number.parseInt(qualityMatch[1], 10)

    // Extract current stats from the amulet description
    const statsText = await amuletContainer
      .locator('.ml68.mt10.mb10.mr10.sh.small.lorange')
      .textContent()

    // Extract current attributes (e.g., "+100 to all attributes")
    const currentStatMatch = statsText?.match(/\+(\d+)\s+to all attributes/)
    const currentStat = currentStatMatch ? Number.parseInt(currentStatMatch[1], 10) : 0

    // Extract current experience bonus
    const currentExpMatch = statsText?.match(/\+(\d+)\s+to.*?experience/)
    const currentExp = currentExpMatch ? Number.parseInt(currentExpMatch[1], 10) : 0

    // Extract current silver bonus
    const currentSilverMatch = statsText?.match(/\+(\d+)\s+to.*?silver/)
    const currentSilver = currentSilverMatch ? Number.parseInt(currentSilverMatch[1], 10) : 0

    // Extract price from upgrade button
    const upgradeButton = page.locator('a[href*="/amulet?upgrade=1"]').first()
    const buttonText = await upgradeButton.textContent()
    const priceMatch = buttonText?.match(/(\d+)/)
    if (!priceMatch) throw new Error('Amulet price container not found')
    const price = Number.parseInt(priceMatch[1], 10)

    // Extract after upgrade stats
    const afterUpgradeText = await page.locator('.cntr.small.mb10').textContent()

    // Extract after upgrade attributes
    const afterStatMatch = afterUpgradeText?.match(/\+(\d+)\s+to all attributes/)
    const afterStat = afterStatMatch ? Number.parseInt(afterStatMatch[1], 10) : 0

    // Extract after upgrade experience
    const afterExpMatch = afterUpgradeText?.match(/\+.*?(\d+)(?=\s*,)/)
    const afterExp = afterExpMatch ? Number.parseInt(afterExpMatch[1], 10) : 0

    // Extract after upgrade silver (last number in the string)
    const afterSilverMatch = afterUpgradeText?.match(/\+.*?(\d+)\s*$/)
    const afterSilver = afterSilverMatch ? Number.parseInt(afterSilverMatch[1], 10) : 0

    // Calculate gains
    const statGain = afterStat - currentStat
    const expBonusGain = afterExp - currentExp
    const silverBonusGain = afterSilver - currentSilver

    return {
      currentLevel,
      expBonusGain,
      silverBonusGain,
      statGain,
      price,
    }
  }
}
