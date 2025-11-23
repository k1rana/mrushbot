import { inject } from "@adonisjs/core";
import { PlaywrightService } from "./playwright_service.js";
import logger from "@adonisjs/core/services/logger";

@inject()
export default class AuthService {
    constructor(private readonly botService: PlaywrightService) { }

    /**
     * Check user credentials on the site
     */
    async checkCredentials(username: string, password: string): Promise<boolean> {
        const context = await this.botService.getContext('mrush.net', username);
        const page = await context.newPage();

        try {
            await page.goto("https://mrush.net");
            await page.fill('input[name="name"]', username);
            await page.fill('input[name="password"]', password);

            const form = page.locator('form[action="/login"]');
            const items = form.locator('input[type="checkbox"]');

            for (let i = 0; i < await items.count(); i++) {
                const c = items.nth(i);

                if (!(await c.isVisible())) continue;

                const box = await c.boundingBox();
                if (!box) continue;

                // Check if the element is out of viewport
                // @ts-ignore
                if (box.y + box.height < 0 || box.y > (await page.viewportSize()).height)
                    continue;

                // Check if the element is covered by another element
                const isCovered = await page.evaluate((el) => {
                    const rect = el.getBoundingClientRect();
                    const x = rect.left + rect.width / 2;
                    const y = rect.top + rect.height / 2;
                    // @ts-ignore
                    const elAtPoint = document.elementFromPoint(x, y);
                    return elAtPoint !== el && !el.contains(elAtPoint);
                }, await c.elementHandle());

                if (isCovered) continue;

                await c.check();
                break;
            }

            await page.click('input[type="submit"][value="Enter"]');
            await page.waitForLoadState('domcontentloaded');
            await page.waitForSelector('a[href="/profile"]', { timeout: 5000 });
        } catch (error) {
            logger.error(`Error during authentication: ${error?.message}`);
            return false;
        } finally {
            page.close();
        }
        return true;
    }
}