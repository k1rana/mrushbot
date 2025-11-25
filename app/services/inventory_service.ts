import logger from "@adonisjs/core/services/logger";
import { BrowserContext, Page } from "playwright";

/**
 * Equip all items that equipable and dismantle the rest.
 */
export default class InventoryService {
    async run(browserContext: BrowserContext): Promise<void> {
        const page = await browserContext.newPage();

        try {
            await page.goto("https://mrush.net/chest");
            await page.waitForLoadState('domcontentloaded');

            // Equip best items until no more equipable items
            await this.findAndEquipBestItems(page);

            // After equipping, dismantle all useless items
            await this.dismantleAllUseless(page);

        } catch (error) {
            logger.error(`Error in InventoryService: ${error}`);
        } finally {
            await page.close();
        }
    }

    private async findAndEquipBestItems(page: Page): Promise<void> {
        let equippedCount = 0;

        while (true) {
            // Find all items with "Equip" button
            const equipButtons = await page.locator('a:has-text("Equip"), button:has-text("Equip")').all();

            if (equipButtons.length === 0) {
                logger.info(`No more equipable items found. Total equipped: ${equippedCount}`);
                break;
            }

            // Parse all items with their stats
            const items = await this.parseEquipableItems(equipButtons);

            if (items.length === 0) {
                logger.info('No valid items to equip');
                break;
            }

            // Sort by M (primary) then N (secondary) in descending order
            items.sort((a, b) => {
                if (b.m !== a.m) return b.m - a.m; // Highest M first
                return b.n - a.n; // If M is same, highest N first
            });

            // Equip the best item
            const bestItem = items[0];
            logger.info(`Equipping item: M=${bestItem.m}, N=${bestItem.n}`);

            try {
                await bestItem.button.click();
                await page.waitForLoadState('domcontentloaded');
                equippedCount++;

                // Small delay to ensure page updates
                await page.waitForTimeout(500);
            } catch (error) {
                logger.error(`Error clicking equip button: ${error}`);
                break;
            }
        }
    }

    private async parseEquipableItems(equipButtons: any[]): Promise<Array<{ m: number, n: number, button: any }>> {
        const items: Array<{ m: number, n: number, button: any }> = [];

        for (const button of equipButtons) {
            try {
                // Get the parent container of the equip button to find stats
                const itemContainer = button.locator('xpath=ancestor::div[contains(@class, "bdr") or contains(@class, "item")]').first();

                if (!await itemContainer.isVisible()) {
                    continue;
                }

                const itemText = await itemContainer.innerText().catch(() => '');

                // Match pattern like "123/456" or just numbers near icons
                const statsMatch = itemText.match(/(\d+)\s*\/\s*(\d+)/);

                if (statsMatch) {
                    const n = parseInt(statsMatch[1], 10);
                    const m = parseInt(statsMatch[2], 10);

                    items.push({ m, n, button });
                } else {
                    // If no N/M pattern, try to find single stat value (treat as M=value, N=0)
                    const singleStatMatch = itemText.match(/\d+/);
                    if (singleStatMatch) {
                        const m = parseInt(singleStatMatch[0], 10);
                        items.push({ m, n: 0, button });
                    }
                }
            } catch (error) {
                logger.debug(`Error parsing item: ${error}`);
            }
        }

        return items;
    }

    private async dismantleAllUseless(page: Page): Promise<void> {
        try {
            // Look for "Dismantle all useless items" button
            const dismantleAllButton = page.locator('a[href="/join_all_item"]:has-text("Dismantle all")');

            if (await dismantleAllButton.isVisible()) {
                logger.info('Dismantling all useless items...');
                await dismantleAllButton.click();
                await page.waitForLoadState('domcontentloaded');
                logger.info('All useless items dismantled');
            } else {
                logger.info('No dismantle all button found (no useless items)');
            }
        } catch (error) {
            logger.error(`Error dismantling items: ${error}`);
        }
    }
}