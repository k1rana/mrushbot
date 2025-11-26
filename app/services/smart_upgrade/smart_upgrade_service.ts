import { BrowserContext, Page } from "playwright";
import TrainingService from "./training_service.js";
import logger from "@adonisjs/core/services/logger";
import { inject } from "@adonisjs/core";
import SharpenService from "./sharpen_service.js";
import AmuletService from "./amulet_service.js";
import SkillService from "./skill_service.js";

@inject()
export default class SmartUpgradeService {
    constructor(
        private readonly trainingService: TrainingService,
        private readonly sharpenService: SharpenService,
        private readonly amuletService: AmuletService,
        private readonly skillService: SkillService
    ) {

    }

    async run(context: BrowserContext): Promise<void> {
        const bestOption = await this.getBestOption(context);

        if (!bestOption) {
            logger.info("No smart upgrade options exceed the efficiency threshold.");
            return;
        }

        await this.executeUpgrade(context, bestOption);
    }

    async runUntilComplete(context: BrowserContext): Promise<void> {
        let iteration = 0;
        const maxIterations = 100; // Safety limit

        while (iteration < maxIterations) {
            iteration++;
            logger.info(`Smart Upgrade iteration ${iteration}`);

            const isTaskAvailable = await this.isTaskAvailable(await context.newPage());

            if (!isTaskAvailable) {
                logger.info("Smart Upgrade task is on cooldown or not available. Stopping.");
                return;
            }

            const bestOption = await this.getBestOption(context);

            if (!bestOption) {
                logger.info("No smart upgrade options exceed the efficiency threshold. Stopping.");
                return;
            }

            logger.info(`Best option: ${bestOption.param} with efficiency rate ${bestOption.efficiencyRate}`);

            await this.executeUpgrade(context, bestOption);

            // Small delay between iterations
            await context.newPage().then(p => p.waitForTimeout(1000).then(() => p.close()));
        }

        logger.warn(`Reached maximum iterations (${maxIterations}). Stopping.`);
    }

    private async getBestOption(context: BrowserContext) {
        const [
            trainMeta,
            sharpenMeta,
            amuletMeta,
            skillMeta
        ] = await Promise.all([
            this.trainingService.calculateEfficiencyRate(context),
            this.sharpenService.calculateEfficiencyRate(context),
            this.amuletService.calculateEfficiencyRate(context),
            this.skillService.calculateEfficiencyRate(context)
        ]);

        const allMeta = ([
            ...trainMeta,
            ...sharpenMeta,
            ...amuletMeta,
            ...skillMeta
        ])
            .filter(meta => meta.isExceedThreshold)
            .sort((a, b) => b.efficiencyRate - a.efficiencyRate);

        return allMeta[0];
    }

    private async executeUpgrade(context: BrowserContext, bestOption: { param: string }) {
        const [key, value] = bestOption.param.split(':');

        const page = await context.newPage();

        try {
            switch (key) {
                case 'train':
                    await this.trainingService.upgrade(value, page);
                    break;

                case 'sharpen':
                    await this.sharpenService.upgrade(value, page);
                    break;

                case 'amulet':
                    await this.amuletService.upgrade(page);
                    break;

                case 'skill':
                    await this.skillService.upgrade(value, page);
                    break;
            }
        } finally {
            await page.close();
        }
    }

    /**
     * Detect task increase hero attribute cooldown
     */
    private async isTaskAvailable(page: Page): Promise<boolean> {
        try {
            await page.goto("https://mrush.net/tasks");

            // Find all task containers
            const taskContainers = await page.locator('.bdr.cnr.bg_blue.mb10').all()

            for (const container of taskContainers) {
                // Get the task title text
                const titleElement = container.locator('.medium')
                const titleText = await titleElement.textContent()

                // Check if this is the "Increase your hero's attributes" task
                if (titleText?.includes("Increase your hero's attributes")) {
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

                    if (progressCount > 0) {
                        // Task has progress indicator, meaning it's ready to act
                        return true
                    }

                    // If neither cooldown nor progress found, assume not ready
                    return false
                }
            }

            // Task not found
            return false
        } catch (error) {
            throw error;
        } finally {
            await page.close();
        }
    }
}