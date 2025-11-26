import EfficiencyCalculator from "#services/utils/efficiency_calculator";
import ExtractorService from "#services/utils/extractor_service";
import { EfficiencyInfo, TrainingInfo } from "#types/smart_upgrade";
import { inject } from "@adonisjs/core";
import logger from "@adonisjs/core/services/logger";
import { BrowserContext, Page } from "playwright";

@inject()
export default class TrainingService {
    constructor(
        private efficiencyCalc: EfficiencyCalculator,
        private readonly extractorService: ExtractorService
    ) { }

    private readonly GOLD_THRESHOLD_RATE = 0.3;
    private readonly SILVER_THRESHOLD_RATE = 0.5;

    async calculateEfficiencyRate(context: BrowserContext): Promise<EfficiencyInfo[]> {
        const page = await context.newPage();

        page.goto("https://mrush.net/train");

        const efficiencyData: EfficiencyInfo[] = [];
        const [level, gold, silver] = await Promise.all([
            this.extractorService.getLevel(page),
            this.extractorService.getGold(page),
            this.extractorService.getSilver(page)
        ]);

        const trainingOptions = await this.extractTrainingOptions(page);

        for (const option of trainingOptions) {
            const { attribute, price, currency } = option;

            let isExceedThreshold = false;
            let normalizedPrice = 0;

            if (currency === 'gold') {

                // Check if price exceeds threshold (30% of available gold)
                const goldThreshold = gold * this.GOLD_THRESHOLD_RATE;
                isExceedThreshold = price > goldThreshold;
                normalizedPrice = this.efficiencyCalc.calcGoldValue(level, price);
            } else {

                // Check if price exceeds threshold (50% of available silver)
                const silverThreshold = silver * this.SILVER_THRESHOLD_RATE;
                isExceedThreshold = price > silverThreshold;
                normalizedPrice = price;
            }

            const efficiencyRate = this.efficiencyCalc.calculate(
                3, // bonus gain fixed at 3
                normalizedPrice
            );

            efficiencyData.push({
                param: `train:${attribute}`,
                efficiencyRate,
                isExceedThreshold
            })
        }

        return efficiencyData;
    }

    async upgrade(attribute: string, page: Page): Promise<void> {
        await page.goto("https://mrush.net/train");

        // Find the section for the specific attribute
        const trainingSections = await page.locator('.bdr.bg_green').all();

        for (const section of trainingSections) {
            const imgSrc = await section.locator('img.item_icon').getAttribute('src');
            if (imgSrc && imgSrc.includes(`train/${attribute}.png`)) {
                // Found the section, now find the train button
                const trainButton = section.locator('xpath=following-sibling::div[contains(@class, "cntr")][1]//a[contains(@class, "ubtn")]').first();

                if (await trainButton.count() > 0) {
                    await trainButton.click();
                    logger.info(`Upgraded attribute: ${attribute}`);
                    return;
                }
            }
        }

        logger.warn(`Could not find upgrade button for attribute: ${attribute}`);
    }

    async extractTrainingOptions(page: Page): Promise<TrainingInfo[]> {
        const trainingOptions: TrainingInfo[] = [];

        // Get all training sections
        const trainingSections = await page.locator('.bdr.bg_green').all();

        for (const section of trainingSections) {
            // Extract attribute name from image src
            const imgSrc = await section.locator('img.item_icon').getAttribute('src');
            const attributeMatch = imgSrc?.match(/train\/(\w+)\.png/);
            const attribute = attributeMatch ? attributeMatch[1] : '';

            // Extract bonus value (e.g., "+12" or "+3")
            // Note: If level is 0, bonus text might not be present or different
            let bonus = 0;
            try {
                const bonusLocator = section.locator('.darkgreen_link.font_15, .font_15');
                if (await bonusLocator.count() > 0) {
                    const bonusText = await bonusLocator.textContent();
                    const bonusMatch = bonusText?.match(/\+(\d+)/);
                    bonus = bonusMatch ? parseInt(bonusMatch[1], 10) : 0;
                } else {
                    // Fallback for level 0 or when bonus is not explicitly shown with + sign
                    bonus = 0;
                }
            } catch (e) {
                bonus = 0; // Default fallback
            }

            // Extract level info (e.g., "Level: 4 of 200")
            const levelText = await section.locator('.lorange').textContent();
            const levelMatch = levelText?.match(/Level:\s*(\d+)\s*of\s*(\d+)/);
            const currentLevel = levelMatch ? parseInt(levelMatch[1], 10) : 0;
            const maxLevel = levelMatch ? parseInt(levelMatch[2], 10) : 200;

            // Find the next "Train" button after this section
            const trainButton = await section.locator('xpath=following-sibling::div[contains(@class, "cntr")][1]//a[contains(@class, "ubtn")]').first();
            const buttonHtml = await trainButton.innerHTML();

            // Extract price and currency
            let price = 0;
            let currency: 'gold' | 'silver' = 'silver';

            if (buttonHtml?.includes('gold.png')) {
                currency = 'gold';
                const priceMatch = buttonHtml.match(/gold\.png[^>]*>\s*([0-9,.km]+)/);
                price = priceMatch ? this.extractorService.parseNumber(priceMatch[1]) : 0;
            } else if (buttonHtml?.includes('silver.png')) {
                currency = 'silver';
                const priceMatch = buttonHtml.match(/silver\.png[^>]*>\s*([0-9,.km]+)/);
                price = priceMatch ? this.extractorService.parseNumber(priceMatch[1]) : 0;
            }

            trainingOptions.push({
                attribute,
                price,
                currency,
                currentLevel,
                maxLevel,
                bonus
            });
        }

        return trainingOptions;
    }
}