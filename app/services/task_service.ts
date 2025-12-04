import logger from "@adonisjs/core/services/logger";
import { BrowserContext, Page } from "playwright";

export default class TaskService {
    async run(context: BrowserContext): Promise<void> {
        const page = await context.newPage();

        try {
            logger.info('Starting story reward collection');
            await page.goto('https://mrush.net/task');
            await page.waitForLoadState('domcontentloaded');
            await this.collectTrophies(page);
            await this.collectAvailableRewards(page);

            logger.info('Starting daily reward collection');
            await page.goto('https://mrush.net/task/daily');
            await page.waitForLoadState('domcontentloaded');
            await this.collectAvailableRewards(page);
        } catch (error) {
            logger.error(`Error in TaskService: ${error}`);
        } finally {
            await page.close();
        }
    }

    private async collectTrophies(page: Page): Promise<void> {
        const trophyButton = page.locator('a.ubtn.green:has-text("Collect Trophies")');

        if (await trophyButton.isVisible()) {
            logger.info('Chapter trophy available! Collecting...');
            await trophyButton.click();
            await page.waitForLoadState('domcontentloaded');
            await page.waitForTimeout(500);
            logger.info('Trophy collected successfully');
        }
    }

    private async collectAvailableRewards(page: Page): Promise<void> {
        let collectedCount = 0;

        while (true) {
            // Find all "Collect reward" buttons (both story and daily tasks)
            const rewardButtons = await page.locator('a[href*="/task/reward"], a[href*="/task/dailyReward"]', { hasText: 'Collect reward' }).all();

            if (rewardButtons.length === 0) {
                logger.info(`No more rewards to collect. Total collected: ${collectedCount}`);
                break;
            }

            // Click the first available reward button
            try {
                const firstButton = rewardButtons[0];
                await firstButton.click();
                collectedCount++;
                logger.info(`Collected reward #${collectedCount}`);

                await page.waitForLoadState('domcontentloaded');
                await page.waitForTimeout(500);
            } catch (error) {
                logger.error(`Error collecting reward: ${error}`);
                break;
            }
        }
    }
}