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
            await page.goto("https://mrush.net/task/daily");

            // Find all task containers
            const taskContainers = await page.locator('.bdr.cnr.bg_blue.mb10', {
                hasText: 'hero'
                // Filter to only tasks related to hero attribute increase
            }).all()

            // If no task containers found, skip (no JS loaded)
            if (taskContainers.length === 0) {
                return false;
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
                    return false;
                }

                const progressText = await progressElement.textContent()

                if (progressText) {
                    // Parse progress text "Progress: 1 of 3"
                    const match = progressText.match(/Progress:\s*(\d+)\s*of\s*(\d+)/);
                    if (match) {
                        const currentProgress = parseInt(match[1], 10);
                        const maxProgress = parseInt(match[2], 10);

                        // Check if the task requires exactly 3 actions and is not yet finished (0, 1, or 2)
                        const isTargetTaskAvailable = maxProgress === 3 && currentProgress < 3;

                        if (isTargetTaskAvailable) {
                            return true;
                        }
                    }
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