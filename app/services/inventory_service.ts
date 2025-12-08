import logger from "@adonisjs/core/services/logger";
import { BrowserContext, Page } from "playwright";

interface BagCapacity {
    current: number;
    max: number;
    percentage: number;
}

interface BagItem {
    id: string;
    name: string;
    quality: number; // 1-5 based on quality_cloth
    throwAwayUrl: string;
}

/**
 * Equip all items that equipable and dismantle the rest.
 */
export default class InventoryService {
    private readonly BAG_THRESHOLD = 0.40; // 40% threshold

    async run(browserContext: BrowserContext): Promise<void> {
        const page = await browserContext.newPage();

        try {
            // First, check bag capacity and throw away items if needed
            await this.manageBagCapacity(page);

            // Then go to chest to equip items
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
        let attempts = 0;
        const MAX_ITERATIONS = 20; // Hard stop to prevent infinite loops

        while (attempts < MAX_ITERATIONS) {
            attempts++;

            const equipButtons = await page.locator('a:has-text("Equip"), button:has-text("Equip")').all();

            if (equipButtons.length === 0) {
                logger.info(`No more equipable items found. Total equipped: ${equippedCount}`);
                break;
            }

            const items = await this.parseEquipableItems(equipButtons);

            if (items.length === 0) {
                logger.info('No valid items to equip');
                break;
            }

            // CHANGE: Strategy is now isolated
            items.sort(this.compareItemStrategy);

            const bestItem = items[0];
            logger.info(`Equipping item: M=${bestItem.m}, N=${bestItem.n}`);

            try {
                // Ensure the element is actually attached before clicking to avoid stale element errors
                if (await bestItem.button.isVisible()) {
                    await bestItem.button.click();
                    await page.waitForLoadState('domcontentloaded');
                    equippedCount++;
                    await page.waitForTimeout(500);
                } else {
                    // If the button we want to click isn't there, force a re-scan
                    logger.warn("Best item button became invisible before click, rescanning...");
                    continue;
                }
            } catch (error) {
                logger.error(`Error clicking equip button: ${error}`);
                // Don't break; continue to try the next iteration unless critical
                continue;
            }
        }

        if (attempts >= MAX_ITERATIONS) {
            logger.warn(`Safety valve triggered: Exceeded ${MAX_ITERATIONS} attempts.`);
        }
    }

    private compareItemStrategy(a: { m: number, n: number }, b: { m: number, n: number }): number {
        if (b.m !== a.m) return b.m - a.m; // Highest M first
        return b.n - a.n; // If M is same, highest N first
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

    private async manageBagCapacity(page: Page): Promise<void> {
        try {
            // Go to profile to check bag capacity
            await page.goto('https://mrush.net/profile');
            await page.waitForLoadState('domcontentloaded');

            const bagCapacity = await this.getBagCapacity(page);

            if (!bagCapacity) {
                logger.warn('Could not determine bag capacity');
                return;
            }

            logger.info(`Bag capacity: ${bagCapacity.current}/${bagCapacity.max} (${Math.round(bagCapacity.percentage * 100)}%)`);

            if (bagCapacity.percentage <= this.BAG_THRESHOLD) {
                logger.info('Bag is below threshold, no need to throw away items');
                return;
            }

            // Calculate how many items to throw away
            const targetCount = Math.floor(bagCapacity.max * this.BAG_THRESHOLD);
            const itemsToThrow = bagCapacity.current - targetCount;

            logger.info(`Need to throw away ${itemsToThrow} items to reach ${Math.round(this.BAG_THRESHOLD * 100)}% capacity`);

            // Go to bag/chest page
            await page.goto('https://mrush.net/chest');
            await page.waitForLoadState('domcontentloaded');

            await this.throwAwayItems(page, itemsToThrow);

        } catch (error) {
            logger.error(`Error managing bag capacity: ${error}`);
        }
    }

    private async getBagCapacity(page: Page): Promise<BagCapacity | null> {
        try {
            // Find the bag link with pattern: Bag (13 of 20)
            const bagLink = page.locator('a[href="/chest"]');
            const bagText = await bagLink.innerText().catch(() => '');

            // Parse pattern like "Bag  (13 of 20)"
            const match = bagText.match(/(\d+)\s+of\s+(\d+)/);

            if (match) {
                const current = parseInt(match[1], 10);
                const max = parseInt(match[2], 10);
                const percentage = current / max;

                return { current, max, percentage };
            }

            return null;
        } catch (error) {
            logger.error(`Error getting bag capacity: ${error}`);
            return null;
        }
    }

    private async throwAwayItems(page: Page, count: number): Promise<void> {
        try {
            // Parse all items in the bag
            const items = await this.parseItemsInBag(page);

            if (items.length === 0) {
                logger.info('No items found in bag');
                return;
            }

            // Sort items by quality (lowest first) - throw away worst items first
            items.sort((a, b) => a.quality - b.quality);

            const itemsToThrowAway = items.slice(0, Math.min(count, items.length));

            logger.info(`Throwing away ${itemsToThrowAway.length} items...`);

            for (const item of itemsToThrowAway) {
                try {
                    logger.info(`Throwing away: ${item.name} (Quality: ${item.quality})`);
                    // Add confirm=1 parameter to skip confirmation
                    const confirmUrl = item.throwAwayUrl.includes('?')
                        ? `${item.throwAwayUrl}&confirm=1`
                        : `${item.throwAwayUrl}?confirm=1`;
                    await page.goto(`https://mrush.net${confirmUrl}`);
                    await page.waitForLoadState('domcontentloaded');
                    await page.waitForTimeout(300);
                } catch (error) {
                    logger.error(`Error throwing away item ${item.id}: ${error}`);
                }
            }

            logger.info(`Successfully threw away ${itemsToThrowAway.length} items`);

        } catch (error) {
            logger.error(`Error throwing away items: ${error}`);
        }
    }

    private async parseItemsInBag(page: Page): Promise<BagItem[]> {
        const items: BagItem[] = [];

        try {
            // Find all item containers with "Throw away" links
            const itemContainers = await page.locator('div.bdr.cnr.bg_blue.mb2').all();

            for (const container of itemContainers) {
                try {
                    // Check if this item has a "Throw away" link
                    const throwAwayLink = container.locator('a.grey1[href*="deleteItem"]');

                    if (!await throwAwayLink.isVisible()) {
                        continue;
                    }

                    const throwAwayUrl = await throwAwayLink.getAttribute('href');

                    if (!throwAwayUrl) {
                        continue;
                    }

                    // Extract item ID from URL (e.g., /item/deleteItem?id=276407380&page=1)
                    const idMatch = throwAwayUrl.match(/id=(\d+)/);
                    if (!idMatch) {
                        continue;
                    }

                    const itemId = idMatch[1];

                    // Get item name
                    const nameLink = container.locator('a[href*="view_player_item"]').first();
                    const itemName = await nameLink.innerText().catch(() => 'Unknown');

                    // Get quality from quality_cloth image (e.g., quality_cloth/1.png means quality 1)
                    const qualityImg = container.locator('img[src*="quality_cloth"]');
                    const qualitySrc = await qualityImg.getAttribute('src').catch(() => '');
                    const qualityMatch = qualitySrc?.match(/quality_cloth\/(\d+)\.png/);
                    const quality = qualityMatch ? parseInt(qualityMatch[1], 10) : 1;

                    items.push({
                        id: itemId,
                        name: itemName,
                        quality: quality,
                        throwAwayUrl: throwAwayUrl
                    });

                } catch (error) {
                    logger.debug(`Error parsing item container: ${error}`);
                }
            }

            logger.info(`Parsed ${items.length} items from bag`);

        } catch (error) {
            logger.error(`Error parsing items in bag: ${error}`);
        }

        return items;
    }
}