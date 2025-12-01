import EfficiencyCalculator from "#services/utils/efficiency_calculator";
import ExtractorService from "#services/utils/extractor_service";
import { BaseSmartUpgrade } from "#types/interfaces/base_smart_upgrade";
import { EfficiencyInfo, SharpenInfo } from "#types/smart_upgrade";
import { inject } from "@adonisjs/core";
import logger from "@adonisjs/core/services/logger";
import { BrowserContext, Page } from "playwright";

@inject()
export default class SharpenService implements BaseSmartUpgrade {
    private readonly THRESHOLD_RATE = {
        gold: 0.3,
        silver: 0.5
    } as const;

    constructor(
        private readonly efficiencyCalc: EfficiencyCalculator,
        private readonly extractorService: ExtractorService
    ) { }

    async upgrade(itemId: string, page: Page): Promise<void> {
        try {
            await page.goto("https://mrush.net/item/blacksmith");
            // Find all item containers
            const itemContainers = await page.locator('.bdr.cnr.bg_blue.mb2').all()

            for (const container of itemContainers) {
                // Find the upgrade button for this container
                const upgradeButton = container.locator('xpath=following-sibling::div[1]//a[contains(@href, "/item/grind?id=")]').first()

                // Check if button exists
                const buttonCount = await upgradeButton.count()
                if (buttonCount === 0) continue

                // Extract itemId from the upgrade button link
                const href = await upgradeButton.getAttribute('href')
                const itemIdMatch = href?.match(/id=(\d+)/)
                if (!itemIdMatch) continue

                const foundItemId = itemIdMatch[1]

                // Normalize both to string for comparison
                const normalizedFoundId = String(foundItemId)
                const normalizedItemId = String(itemId)

                // Check if this is the item we're looking for
                if (normalizedFoundId === normalizedItemId) {
                    // Click the sharpen button
                    await upgradeButton.click()

                    // Wait for navigation or page update
                    await page.waitForLoadState('networkidle')
                    logger.info(`Item ${itemId} sharpened successfully.`);
                    return;
                }
            }

            // Item not found
            logger.warn(`Item with ID ${itemId} not found`)
        } catch (e) {
            logger.error(`Error sharpening item ${itemId}:`, e)
        }
    }

    async calculateEfficiencyRate(context: BrowserContext): Promise<EfficiencyInfo[]> {
        const page = await context.newPage();
        try {
            await page.goto("https://mrush.net/item/blacksmith");

            const sharpenOptions = await this.extractSharpenOptions(page);

            const meta = await this.extractorService.extractMeta(page);
            const infos: EfficiencyInfo[] = [];

            for (const option of sharpenOptions) {
                const { itemId, cost, currency } = option;
                const gain = 2 * 3; // static gain: 2 point per attribute

                let value = cost;
                let isExceedThreshold = this.efficiencyCalc.isExceedThreshold(
                    this.THRESHOLD_RATE[currency],
                    meta[currency],
                    cost
                );

                if (currency === 'gold') {
                    value = this.efficiencyCalc.calcGoldValue(meta.level, cost);
                }

                const efficiencyRate = this.efficiencyCalc.calculate(
                    gain,
                    value,
                );

                infos.push({
                    param: `sharpen:${itemId}`,
                    efficiencyRate,
                    isExceedThreshold
                });
            }


            return infos;
        } catch (error) {
            logger.error({ err: error }, "Error calculating sharpen efficiency");
            return [];
        } finally {
            await page.close();
        }
    }

    private async extractSharpenOptions(page: Page): Promise<SharpenInfo[]> {
        const items: SharpenInfo[] = []

        // Find all item containers
        const itemContainers = await page.locator('.bdr.cnr.bg_blue.mb2').all()

        for (const container of itemContainers) {
            try {
                // Find the next sibling div that contains the upgrade button
                const upgradeButton = container.locator('xpath=following-sibling::div[1]//a[contains(@href, "/item/grind?id=")]').first()

                // Check if button exists
                const buttonCount = await upgradeButton.count()
                if (buttonCount === 0) continue

                // Extract itemId from the upgrade button link
                const href = await upgradeButton.getAttribute('href')
                const itemIdMatch = href?.match(/id=(\d+)/)
                if (!itemIdMatch) continue
                const itemId = itemIdMatch[1]

                // Extract current level from item name (the +X after the name)
                const itemNameLink = container.locator('.mt5.mb5.sh.small a').first()
                const parentDiv = itemNameLink.locator('xpath=..')
                const divText = await parentDiv.textContent()
                const levelMatch = divText?.match(/\+(\d+)/)
                const currentLevel = levelMatch ? parseInt(levelMatch[1], 10) : 0

                // Extract currency and cost from the upgrade button
                const costImage = upgradeButton.locator('img[src*="/icons/"]').first()
                const costSrc = await costImage.getAttribute('src') || ''
                const currency = costSrc.includes('gold.png') ? 'gold' : 'silver'

                const costText = await upgradeButton.textContent() || ''
                const costMatch = costText.match(/[\d,]+/)
                if (!costMatch) continue

                // Remove commas and parse cost
                const cost = parseInt(costMatch[0].replace(/,/g, ''), 10)

                items.push({
                    itemId,
                    currency,
                    cost,
                    currentLevel
                })
            } catch (e) {
                console.error('Error parsing item:', e)
            }
        }

        return items
    }
}