import { chromium, Browser, BrowserContext, devices } from 'playwright'
import logger from '@adonisjs/core/services/logger'
import app from '@adonisjs/core/services/app'
import fs from 'node:fs'
import config from '@adonisjs/core/services/config'
import ProxyService from '#services/proxy_service'
import string from '@adonisjs/core/helpers/string'


// Data type for active session in RAM
interface ActiveSession {
    context: BrowserContext
    timer: NodeJS.Timeout
}

export default class PlaywrightService {
    private browser: Browser | null = null
    private proxyService: ProxyService

    constructor(proxyService: ProxyService) {
        this.proxyService = proxyService
    }

    // Map to track logged-in users
    // Key format: "SERVER_USERNAME" (example: "Asia1_DarkSlayer")
    private activeSessions = new Map<string, ActiveSession>()

    // Browser will automatically kill context if no activity for 30 minutes
    private readonly IDLE_TIMEOUT_MS = 30 * 60 * 1000

    /**
     * Singleton Browser Instance (One browser for all users)
     */
    private async getBrowser(): Promise<Browser> {
        if (!this.browser || !this.browser.isConnected()) {

            logger.info('Launching Playwright Chromium...')
            this.browser = await chromium.launch({
                headless: config.get('playwright.headless'),
                args: [
                    '--no-sandbox',
                    '--disable-setuid-sandbox',
                    '--blink-settings=imagesEnabled=false' // Disable images for performance
                ],
            })
        }
        return this.browser
    }

    /**
     * Get specific Context based on Server & Username
     */
    async getContext(server: string, username: string): Promise<BrowserContext> {
        // 1. Create unique Composite Key
        const sessionKey = `${server}-${string.snakeCase(username)}`

        // 2. Check if session is still alive in RAM?
        if (this.activeSessions.has(sessionKey)) {
            const session = this.activeSessions.get(sessionKey)!

            // RESET Death Timer (Extend session life)
            clearTimeout(session.timer)
            session.timer = this.scheduleCleanup(sessionKey)
            this.activeSessions.set(sessionKey, session)

            return session.context
        }

        // 3. If not in RAM, prepare browser & file path
        const browser = await this.getBrowser()
        const storageDir = app.makePath(`storage/sessions/${server}`) // Folder per server for organization
        const storagePath = `${storageDir}/${username}.json`

        // Ensure folder exists
        if (!fs.existsSync(storageDir)) {
            fs.mkdirSync(storageDir, { recursive: true })
        }

        let context: BrowserContext

        // 4. Check if cookies file exists (Resume Session)
        const deviceKeys = Object.keys(devices);
        const randomKey = deviceKeys[Math.floor(Math.random() * deviceKeys.length)];
        const randomDevice = devices[randomKey];
        logger.debug(`Using device: ${randomKey}`);

        // Get Proxy
        const proxy = await this.proxyService.getProxy()
        const proxyOptions = proxy ? {
            server: proxy.server,
            username: proxy.username,
            password: proxy.password,
            bypass: proxy.bypass
        } : undefined

        if (proxy) {
            logger.info(`Using proxy: ${proxy.server} for ${sessionKey}`)
        }

        if (fs.existsSync(storagePath)) {
            logger.debug(`Restoring session: ${sessionKey}`)
            context = await browser.newContext({
                ...randomDevice,
                storageState: storagePath,
                proxy: proxyOptions
            })
        } else {
            logger.debug(`Creating FRESH session: ${sessionKey}`)
            context = await browser.newContext({
                ...randomDevice,
                proxy: proxyOptions
            })
        }

        // 5. Save to RAM with Idle Timer
        const timer = this.scheduleCleanup(sessionKey)
        this.activeSessions.set(sessionKey, { context, timer })

        // Listen to context events to reset timer on activity
        context.on('page', () => {
            const session = this.activeSessions.get(sessionKey)
            if (session) {
                clearTimeout(session.timer)
                session.timer = this.scheduleCleanup(sessionKey)
                logger.debug(`Timer reset for ${sessionKey} (page activity)`)
            }
        })

        return context
    }

    /**
     * Call this after successful login or task completion to save cookies
     */
    async saveState(server: string, username: string) {
        const sessionKey = `${server}_${username}`
        const session = this.activeSessions.get(sessionKey)

        if (session) {
            const storageDir = app.makePath(`storage/sessions/${server}`)
            if (!fs.existsSync(storageDir)) fs.mkdirSync(storageDir, { recursive: true })

            await session.context.storageState({ path: `${storageDir}/${username}.json` })
            logger.info(`State saved for: ${sessionKey}`)
        }
    }

    /**
     * Helper: Timer to kill idle context
     */
    private scheduleCleanup(key: string): NodeJS.Timeout {
        return setTimeout(async () => {
            const session = this.activeSessions.get(key)
            if (session) {
                const pagesCount = session.context.pages().length
                if (pagesCount > 0) {
                    // Still has active pages, reschedule
                    session.timer = this.scheduleCleanup(key)
                    logger.debug(`Session has ${pagesCount} active pages, rescheduled: ${key}`)
                } else {
                    await this.forceClose(key)
                }
            }
        }, this.IDLE_TIMEOUT_MS)
    }

    /**
     * Force close session (Clean RAM)
     */
    async forceClose(key: string) { // Key can be "SERVER_USERNAME"
        const session = this.activeSessions.get(key)
        if (!session) return

        logger.info(`Closing idle session: ${key}`)
        try {
            // Optional: Save last state before dying
            // await session.context.storageState(...) 
            await session.context.close()
        } catch (e) {
            logger.error(`Error closing context ${key}: ${e.message}`)
        } finally {
            this.activeSessions.delete(key)
        }
    }

    /**
     * Total Cleanup (on server shutdown)
     */
    async shutdown() {
        if (this.browser?.isConnected()) {
            logger.info('Shutting down Playwright Service...')
        }

        // Close all user contexts first
        for (const [_, session] of this.activeSessions) {
            clearTimeout(session.timer)
            await session.context.close()
        }
        this.activeSessions.clear()

        // Close main browser
        if (this.browser) {
            await this.browser.close()
            this.browser = null
        }
    }
}