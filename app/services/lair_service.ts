import { BrowserContext } from "playwright";
import logger from "@adonisjs/core/services/logger";

export default class LairService {
    async run(browserContext: BrowserContext): Promise<void> {
        const page = await browserContext.newPage();

        try {
            await page.goto("https://mrush.net/lair");

            while (true) {
                let actionTaken = false;
                const attackElements = await page.locator('a:has-text("Attack"), input[value="Attack"]').all();

                for (const element of attackElements) {
                    const isVisible = await element.isVisible();

                    if (isVisible) {
                        const boundingBox = await element.boundingBox();

                        if (boundingBox &&
                            boundingBox.x >= 0 &&
                            boundingBox.y >= 0 &&
                            boundingBox.width > 0 &&
                            boundingBox.height > 0) {

                            logger.info('Lair: Attacking...');
                            await element.click();
                            await page.waitForLoadState('domcontentloaded');
                            actionTaken = true;
                            break;
                        }
                    }
                }

                if (actionTaken) continue;

                // Check for result (Retreat/Reward)
                const resultEl = page.locator('div.nr.cntr.lyell', { hasText: 'Reward:' }).first();
                if (await resultEl.isVisible()) {
                    const text = await resultEl.innerText();
                    logger.info(`Lair Result: ${text.replace(/\n/g, ' ').trim()}`);

                    await page.goto("https://mrush.net/lair");
                    continue;
                }

                // Check for Cooldown
                const cooldownEl = page.locator('div', { hasText: 'Come back in' }).first();
                if (await cooldownEl.isVisible()) {
                    const text = await cooldownEl.innerText();
                    logger.info(`Lair Cooldown: ${text.replace(/\n/g, ' ').trim()}`);
                    break;
                }

                logger.info('Lair: No targets found.');
                break;
            }
        } catch (error) {
            logger.error(`Error in LairService: ${error}`);
        } finally {
            await page.close();
        }
    }
}