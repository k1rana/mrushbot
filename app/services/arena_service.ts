import { inject } from "@adonisjs/core";
import { type BrowserContext } from "playwright";
import logger from "@adonisjs/core/services/logger";

@inject()
export default class ArenaService {
    async run(browserContext: BrowserContext): Promise<void> {
        const page = await browserContext.newPage();

        try {
            await page.goto("https://mrush.net/arena");
            let attackedCount = 0;

            while (true) {
                const attackButtons = await page.locator('a:has-text("Attack")').all();

                let actionTaken = false;

                if (attackButtons.length > 0) {
                    for (const button of attackButtons) {
                        const isVisible = await button.isVisible();

                        if (isVisible) {
                            const boundingBox = await button.boundingBox();

                            if (boundingBox && boundingBox.x >= 0 && boundingBox.y >= 0 && boundingBox.width > 0 && boundingBox.height > 0) {
                                await button.click();
                                attackedCount++;
                                logger.info(`Attacked arena enemy #${attackedCount}`);
                                await page.waitForLoadState('domcontentloaded');
                                actionTaken = true;
                                break;
                            }
                        }
                    }
                }

                if (!actionTaken) {
                    const cooldownEl = page.locator('div.ml5.mt5.mb5.sh.small', { hasText: 'Come back in' }).first();

                    if (await cooldownEl.isVisible()) {
                        const text = await cooldownEl.innerText();
                        const match = text.match(/Come back in\s*([\d\w\s]+?)\s*to continue/i);

                        if (match) {
                            logger.info(`Cooldown active. Time remaining: ${match[1].replace(/\n/g, ' ').trim()}`);
                        } else {
                            logger.info('Cooldown active (time parse failed).');
                        }
                    } else {
                        logger.info('No more targets.');
                    }

                    logger.info(`Total enemies attacked: ${attackedCount}`);
                    break;
                }
            }
        } catch (error) {
            console.error('Error in ArenaService:', error);
        }
    }
}