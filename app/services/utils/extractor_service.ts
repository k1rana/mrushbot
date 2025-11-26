import { Page } from "playwright";

export default class ExtractorService {
    /**
     * Parse number with k/m notation (e.g., "1.5k" = 1500, "2.3m" = 2300000)
     */
    parseNumber(value: string): number {
        const cleaned = value.toLowerCase().replace(/,/g, '');

        if (cleaned.includes('m')) {
            return Math.floor(parseFloat(cleaned.replace('m', '')) * 1000000);
        }

        if (cleaned.includes('k')) {
            return Math.floor(parseFloat(cleaned.replace('k', '')) * 1000);
        }

        return parseInt(cleaned, 10);
    }

    async getLevel(page: Page): Promise<number> {
        // Method 1: Extract from jsInterface.event script
        try {
            const scripts = await page.locator('script').all();
            for (const script of scripts) {
                const content = await script.textContent();
                if (content && content.includes('jsInterface.event')) {
                    const match = content.match(/level=(\d+)/);
                    if (match) {
                        return parseInt(match[1], 10);
                    }
                }
            }
        } catch (error) {
            // Continue to fallback
        }

        // Method 2: Extract from progress bar (fallback)
        try {
            const levelElement = page.locator('table.bgc_prg td.va_m.plr10.nwr').first();
            if (await levelElement.count() > 0) {
                const text = await levelElement.textContent();
                if (text) {
                    const levelMatch = text.match(/(\d+)/);
                    if (levelMatch) {
                        return parseInt(levelMatch[1], 10);
                    }
                }
            }
        } catch (error) {
            // Continue
        }

        throw new Error('Unable to extract level from page');
    }

    private async getResourceText(page: Page): Promise<string> {
        // Try to find "Your Resources" section first
        try {
            const resourcesSection = page.locator('.cntr.lorange.small:has-text("Your Resources")');
            const count = await resourcesSection.count();
            if (count > 0) {
                // Use innerHTML to preserve image tags for regex matching
                return await resourcesSection.first().innerHTML();
            }
        } catch (error) {
            // Continue to fallback
        }

        // Fallback to footer section
        try {
            const footerLocator = page.locator('.cntr .lorange.small');
            const count = await footerLocator.count();

            for (let i = 0; i < count; i++) {
                // Use innerHTML to preserve image tags for regex matching
                const html = await footerLocator.nth(i).innerHTML();
                if (html && html.includes('gold.png')) {
                    return html;
                }
            }
        } catch (error) {
            // Continue
        }

        throw new Error('Unable to find resource text on page');
    }

    async getGold(page: Page): Promise<number> {
        const resourceText = await this.getResourceText(page);
        const match = resourceText.match(/gold\.png[^>]*>\s*([0-9,.km]+)/);
        if (match) {
            return this.parseNumber(match[1]);
        }

        throw new Error('Unable to extract gold from page');
    }

    async getSilver(page: Page): Promise<number> {
        const resourceText = await this.getResourceText(page);
        const match = resourceText.match(/silver\.png[^>]*>\s*([0-9,.km]+)/);
        if (match) {
            return this.parseNumber(match[1]);
        }

        throw new Error('Unable to extract silver from page');
    }

    async extractMeta(page: Page): Promise<{ level: number; gold: number; silver: number }> {
        const [level, gold, silver] = await Promise.all([
            this.getLevel(page),
            this.getGold(page),
            this.getSilver(page),
        ]);
        return { level, gold, silver };
    }
}