import EfficiencyCalculator from '#services/utils/efficiency_calculator'
import ExtractorService from '#services/utils/extractor_service'
import { BaseSmartUpgrade } from '#types/interfaces/base_smart_upgrade'
import { EfficiencyInfo, SkillInfo } from '#types/smart_upgrade'
import { inject } from '@adonisjs/core'
import { userLogger } from '#services/utils/user_logger'
import { BrowserContext, Page } from 'playwright'

@inject()
export default class SkillService implements BaseSmartUpgrade {
  private readonly THRESHOLD_RATE = {
    gold: 0.31,
    silver: 0.52,
  } as const

  constructor(
    private readonly extractorService: ExtractorService,
    private readonly efficiencyCalc: EfficiencyCalculator
  ) {}

  async calculateEfficiencyRate(context: BrowserContext): Promise<EfficiencyInfo[]> {
    const page = await context.newPage()
    const efficiencyInfos: EfficiencyInfo[] = []

    try {
      await page.goto('https://mrush.net/ability')

      const skillInfos = await this.extractSkillInfo(page)
      const meta = await this.extractorService.extractMeta(page)

      for (const { cost, currency, name, currentLevel } of skillInfos) {
        // Base gain: 5 stat + 2 benefit = 7
        let gain = 5 + 2

        // 🎯 TROPHY BOOST: Skill level 0 (first unlock) gets 5x boost
        // This makes skills like Fury lv1 (50 gold) competitive with mid-tier training
        // So it gets executed AFTER cheap silver upgrades, but BEFORE expensive gold ones
        // Needed for Troll Trophy: "Upgrade the Fury skill to level 1" (internal id often 'rage')
        if (
          currentLevel === 0 &&
          (name.toLowerCase() === 'fury' || name.toLowerCase() === 'rage')
        ) {
          gain *= 5 // 7 * 5 = 35, efficiency ~ 0.002 (competes with training lv15)
        }

        const efficiencyRate = this.efficiencyCalc.calculate(
          gain,
          currency === 'gold' ? this.efficiencyCalc.calcGoldValue(meta.level, cost) : cost
        )

        const isExceedThreshold = this.efficiencyCalc.isExceedThreshold(
          currency === 'gold' ? this.THRESHOLD_RATE.gold : this.THRESHOLD_RATE.silver,
          currency === 'gold' ? meta.gold : meta.silver,
          cost
        )

        efficiencyInfos.push({
          param: `skill:${name}`,
          efficiencyRate,
          isExceedThreshold,
        })
      }
    } catch (error) {
      userLogger.error(page, `Error calculating skill efficiency: ${error}`)
      return []
    } finally {
      await page.close()
    }

    return efficiencyInfos
  }

  async upgrade(name: string, page: Page): Promise<void> {
    await page.goto('https://mrush.net/ability')

    // Target the anchor with class 'ubtn' (upgrade button) that specifically contains the skill slug in its URL.
    // Pattern: <a href="/train_ability?ability=rage&..." class="ubtn ...">
    const button = page.locator(`a.ubtn[href*="ability=${name}"]`).first()

    // Critical Check: Ensure button exists before clicking.
    // In this game, the button completely disappears if the skill is maxed or requirements aren't met.
    if (await button.isVisible()) {
      await button.click()
    } else {
      userLogger.warn(
        page,
        `Upgrade button for '${name}' not found. (Possible reasons: Max level, insufficient gold, or wrong name)`
      )
    }
  }

  private async extractSkillInfo(page: Page): Promise<SkillInfo[]> {
    const results: SkillInfo[] = []

    // 1. Select all skill description blocks
    const skillBlocks = await page.locator('.bdr.bg_green').all()

    for (const block of skillBlocks) {
      // --- Extraction: Skill ID (name) ---
      // Kita ambil dari href link pertama di blok tersebut.
      // HTML contoh: <a class="ml10" href="/view_ability?ability=rage">
      const anchorLocator = block.locator('a[href*="ability="]').first()
      const href = (await anchorLocator.getAttribute('href')) || ''

      // Regex untuk ambil value setelah 'ability='
      // Cocokkan "rage" dalam "/view_ability?ability=rage"
      const idMatch = href.match(/ability=([^&]+)/)
      const name = idMatch ? idMatch[1] : 'unknown'

      // --- Extraction: Level ---
      // HTML contoh: "Level: 0 of 100"
      const blockText = (await block.textContent()) || ''
      const levelMatch = blockText.match(/Level:\s*(\d+)/)
      const currentLevel = levelMatch ? Number.parseInt(levelMatch[1], 10) : 0

      // --- Extraction: Cost & Currency ---
      // Pindah ke elemen sibling berikutnya (tombol upgrade)
      const buttonLocator = block
        .locator('xpath=following-sibling::div[1]//a[contains(@class, "ubtn")]')
        .first()

      // Pastikan tombol ada (skill mungkin sudah max level)
      if ((await buttonLocator.count()) > 0) {
        // Currency dari nama file gambar (gold.png -> gold)
        const imgLocator = buttonLocator.locator('img')
        const src = (await imgLocator.getAttribute('src')) || ''
        const currencyMatch = src.match(/\/([^\/]+)\.png/)
        const currency = currencyMatch ? currencyMatch[1] : 'unknown'

        // Cost dari teks angka di akhir string
        const costTextLocator = buttonLocator.locator('.ur')
        const costText = (await costTextLocator.textContent()) || ''
        const costMatch = costText.match(/(\d+)$/)
        const cost = costMatch ? Number.parseInt(costMatch[1], 10) : 0

        results.push({
          name,
          currentLevel,
          currency,
          cost,
        })
      }
    }

    return results
  }
}
