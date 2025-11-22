// @ts-nocheck
import { inject } from "@adonisjs/core";
import { chromium, devices } from "playwright";
import { PlaywrightService } from "./playwright_service.js";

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

            await page.evaluate(() => {
                ``
                const checkboxes = document.querySelectorAll('input[type="checkbox"]');

                for (const cb of checkboxes) {
                    const rect = cb.getBoundingClientRect();

                    // Cek: ada di layar & punya dimensi
                    if (rect.x >= 0 && rect.x < window.innerWidth &&
                        rect.y >= 0 && rect.y < window.innerHeight &&
                        rect.width > 0 && rect.height > 0) {

                        // Double check parent tidak hidden
                        let parent = cb.parentElement;
                        let isHidden = false;

                        for (let i = 0; i < 10 && parent; i++) {
                            const style = window.getComputedStyle(parent);
                            if (style.display === 'none' ||
                                parseInt(style.marginLeft) < -1000 ||
                                (style.overflow === 'hidden' && parseInt(style.height) === 0)) {
                                isHidden = true;
                                break;
                            }
                            parent = parent.parentElement;
                        }

                        if (!isHidden) {
                            cb.click();
                            console.log('Clicked visible checkbox!');
                            return true;
                        }
                    }
                }
                return false;
            });

            await page.click('input[type="submit"][value="Enter"]');
            await page.waitForSelector('a[href="/profile"]', { timeout: 10000 });
        } catch (error) {
            this.logger.error(`Error during authentication: ${error.message}`);
            return false;
        }
        return true;
    }

    private randomUserAgent(): string {
        const userAgents = Object.values(devices);
        const randomIndex = Math.floor(Math.random() * userAgents.length);
        return userAgents[randomIndex].userAgent;
    }
}