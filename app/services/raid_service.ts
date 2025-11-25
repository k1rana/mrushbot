import logger from "@adonisjs/core/services/logger";
import { BrowserContext, Page } from "playwright";

export default class RaidService {
    async run(browserContext: BrowserContext): Promise<void> {
        const page = await browserContext.newPage();

        try {
            await page.goto("https://mrush.net/travel");

            // Check if already in ongoing raid
            if (await this.isRaidOngoing(page)) {
                return;
            }

            // Select raid location if needed
            await this.selectRaidLocation(page);

            // Start encounter loop
            await this.processEncounters(page);

        } catch (error) {
            logger.error(`Error in RaidService: ${error}`);
        } finally {
            await page.close();
        }
    }

    private async isRaidOngoing(page: Page): Promise<boolean> {
        try {
            const ongoingRaid = page.locator('span#timer_travel_start');
            const isVisible = await ongoingRaid.isVisible();

            if (isVisible) {
                const timerText = await ongoingRaid.innerText().catch(() => '');
                logger.info(`Character is already in a raid. ${timerText}`);
                return true;
            }
        } catch (error) {
            logger.debug(`Error checking raid status: ${error}`);
        }

        return false;
    }

    private async selectRaidLocation(page: Page): Promise<void> {
        try {
            const raidLocations = await page.locator('a.ubtn.inbl.green[href^="/go_travel?id="]').all();

            if (raidLocations.length === 0) {
                return;
            }

            // Select last location (longest duration)
            const lastRaid = raidLocations[raidLocations.length - 1];
            const raidName = await lastRaid.locator('span.ur').innerText().catch(() => 'Unknown');

            logger.info(`Starting raid: ${raidName}`);
            await lastRaid.click();
            await page.waitForLoadState('domcontentloaded');

            // Navigate back to /travel
            await page.goto("https://mrush.net/travel");
            await page.waitForLoadState('domcontentloaded');
        } catch (error) {
            logger.error(`Error selecting raid location: ${error}`);
            throw error;
        }
    }

    private async processEncounters(page: Page): Promise<void> {
        while (true) {
            const hasEncounter = await this.checkForEncounter(page);

            if (!hasEncounter) {
                logger.info('No more encounters in raid.');
                break;
            }

            await this.handleEncounter(page);
            await this.doBattle(page);

            // Return to travel page for next encounter
            await page.goto("https://mrush.net/travel");
            await page.waitForLoadState('domcontentloaded');
        }
    }

    private async checkForEncounter(page: Page): Promise<boolean> {
        try {
            // Check for encounter text specifically
            const encounterText = page.locator('span.lwhite.tdn').filter({ hasText: 'You encountered' });
            return await encounterText.count() > 0;
        } catch (error) {
            logger.debug(`Error checking for encounter: ${error}`);
            return false;
        }
    }

    private async handleEncounter(page: Page): Promise<void> {
        try {
            // Get the encounter text
            const encounterText = page.locator('span.lwhite.tdn').filter({ hasText: 'You encountered' });
            const text = await encounterText.innerText().catch(() => '');

            if (!text) {
                logger.debug('No encounter text found');
                return;
            }

            logger.info(`Encountered: ${text}`);

            // Click the attack button
            const encounterAttackButton = page.locator('a[href*="/travel?action=enter"].ubtn:has-text("Attack")');

            if (await encounterAttackButton.isVisible()) {
                await encounterAttackButton.click();
                await page.waitForLoadState('domcontentloaded');
            } else {
                logger.error('Attack button not found for encounter');
            }
        } catch (error) {
            logger.error(`Error handling encounter: ${error}`);
            throw error;
        }
    }

    private async doBattle(page: Page): Promise<void> {
        let attackCount = 0;

        while (true) {
            const canAttack = await this.tryAttack(page);

            if (!canAttack) {
                logger.info(`  Battle finished after ${attackCount} attacks`);
                await this.logBattleResult(page);
                break;
            }

            attackCount++;
            logger.info(`  Battle attack #${attackCount}`);
        }
    }

    private async tryAttack(page: Page): Promise<boolean> {
        try {
            const battleAttackButton = page.locator('a.ubtn.inbl.mt-15.red.mb2:has-text("Attack")');
            const isVisible = await battleAttackButton.isVisible();

            if (!isVisible) {
                return false;
            }

            await battleAttackButton.click();
            await page.waitForLoadState('domcontentloaded');
            await page.waitForTimeout(500);

            return true;
        } catch (error) {
            logger.debug(`Error during attack: ${error}`);
            return false;
        }
    }

    private async logBattleResult(page: Page): Promise<void> {
        try {
            // Try both result container patterns (victory uses div.nr, defeat uses div.bntf)
            let resultContainer = page.locator('div.nr.cntr.lyell.lh1.p5.sh');
            let isVisible = await resultContainer.isVisible();

            if (!isVisible) {
                // Check for defeat result container
                resultContainer = page.locator('div.bntf div.nr.cntr.lyell.lh1.p5.sh');
                isVisible = await resultContainer.isVisible();
            }

            if (!isVisible) {
                logger.debug('No battle result container found');
                return;
            }

            const fullText = await resultContainer.innerText().catch(() => '');

            // Extract result (Victory or retreat/defeat)
            let resultText = 'Unknown';
            if (fullText.includes('Victory')) {
                resultText = 'Victory';
            } else if (fullText.includes('retreat')) {
                resultText = 'Defeat (Retreat)';
            }

            // Extract rewards
            const silverMatch = fullText.match(/(\d+)\s*,\s*<img.*?expirience/);
            const expMatch = fullText.match(/expirience\.png"?>(\d+)/);

            const silver = silverMatch?.[1] ?? '0';
            const exp = expMatch?.[1] ?? '0';

            logger.info(`  Result: ${resultText} | Rewards: ${silver} silver, ${exp} exp`);
        } catch (error) {
            logger.debug(`Error logging battle result: ${error}`);
        }
    }
}