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
    private browserInit: Promise<Browser> | null = null
    private activeSessions = new Map<string, ActiveSession>()
    private readonly IDLE_TIMEOUT_MS = 30 * 60 * 1000

    constructor(private proxyService: ProxyService) { }

    /**
     * Get or create singleton browser instance
     */
    private async getBrowser(): Promise<Browser> {
        if (this.browser?.isConnected()) {
            return this.browser
        }

        if (this.browserInit) {
            return this.browserInit
        }

        logger.info('Launching Playwright Chromium...')

        this.browserInit = (async () => {
            try {
                this.browser = await chromium.launch({
                    headless: config.get('playwright.headless'),
                    args: [
                        '--no-sandbox',
                        '--disable-setuid-sandbox',
                        '--blink-settings=imagesEnabled=false',
                    ],
                })
                return this.browser
            } finally {
                this.browserInit = null
            }
        })()

        return this.browserInit
    }

    /**
     * Get or create browser context for specific user
     */
    async getContext(server: string, username: string): Promise<BrowserContext> {
        const sessionKey = this.createSessionKey(server, username)

        const existing = this.activeSessions.get(sessionKey)
        if (existing) {
            this.resetSessionTimer(sessionKey, existing)
            return existing.context
        }

        const browser = await this.getBrowser()
        const storagePath = this.getStoragePath(server, username)
        const contextOptions = await this.createContextOptions(storagePath)

        const context = await browser.newContext(contextOptions)
        this.registerSession(sessionKey, context)

        return context
    }

    /**
     * Create unique session key from server and username
     */
    private createSessionKey(server: string, username: string): string {
        return `${server}-${string.snakeCase(username)}`
    }

    /**
     * Reset session idle timer
     */
    private resetSessionTimer(sessionKey: string, session: ActiveSession): void {
        clearTimeout(session.timer)
        session.timer = this.scheduleCleanup(sessionKey)
    }

    /**
     * Get storage path for session state
     */
    private getStoragePath(server: string, username: string): string {
        const storageDir = app.makePath(`storage/sessions/${server}`)
        if (!fs.existsSync(storageDir)) {
            fs.mkdirSync(storageDir, { recursive: true })
        }
        return `${storageDir}/${username}.json`
    }

    /**
     * Create browser context options with device and proxy
     */
    private async createContextOptions(storagePath: string) {
        const deviceKeys = Object.keys(devices)
        const randomDevice = devices[deviceKeys[Math.floor(Math.random() * deviceKeys.length)]]

        const proxy = await this.proxyService.getProxy()
        const proxyOptions = proxy
            ? {
                server: proxy.server,
                username: proxy.username,
                password: proxy.password,
                bypass: proxy.bypass,
            }
            : undefined

        return {
            ...randomDevice,
            storageState: fs.existsSync(storagePath) ? storagePath : undefined,
            proxy: proxyOptions,
        }
    }

    /**
     * Register new session with timer and event listener
     */
    private registerSession(sessionKey: string, context: BrowserContext): void {
        const timer = this.scheduleCleanup(sessionKey)
        this.activeSessions.set(sessionKey, { context, timer })

        context.on('page', () => {
            const session = this.activeSessions.get(sessionKey)
            if (session) {
                this.resetSessionTimer(sessionKey, session)
            }
        })
    }


    /**
     * Save session state to disk
     */
    async saveState(server: string, username: string): Promise<void> {
        const sessionKey = this.createSessionKey(server, username)
        const session = this.activeSessions.get(sessionKey)

        if (!session) return

        const storagePath = this.getStoragePath(server, username)
        await session.context.storageState({ path: storagePath })
        logger.info(`State saved for: ${sessionKey}`)
    }

    /**
     * Schedule automatic cleanup for idle session
     */
    private scheduleCleanup(sessionKey: string): NodeJS.Timeout {
        return setTimeout(async () => {
            const session = this.activeSessions.get(sessionKey)
            if (!session) return

            const pagesCount = session.context.pages().length
            if (pagesCount > 0) {
                session.timer = this.scheduleCleanup(sessionKey)
                logger.debug(`Session ${sessionKey} has ${pagesCount} active pages, rescheduled`)
            } else {
                await this.forceClose(sessionKey)
            }
        }, this.IDLE_TIMEOUT_MS)
    }

    /**
     * Force close a specific session
     */
    async forceClose(sessionKey: string): Promise<void> {
        const session = this.activeSessions.get(sessionKey)
        if (!session) return

        logger.info(`Closing session: ${sessionKey}`)

        try {
            clearTimeout(session.timer)
            session.context.removeAllListeners()
            await session.context.close()
        } catch (error) {
            logger.error(`Error closing session ${sessionKey}:`, error)
        } finally {
            this.activeSessions.delete(sessionKey)
        }
    }

    /**
     * Shutdown service and cleanup all resources
     */
    async shutdown(): Promise<void> {
        if (this.activeSessions.size === 0 && !this.browser) {
            return
        }

        logger.info('Shutting down Playwright Service...')

        await this.closeAllSessions()
        await this.closeBrowser()

        logger.info('Playwright shutdown completed')
    }

    /**
     * Close all active sessions with timeout protection
     */
    private async closeAllSessions(): Promise<void> {
        const closePromises = Array.from(this.activeSessions.entries()).map(
            async ([key, session]) => {
                try {
                    clearTimeout(session.timer)
                    session.context.removeAllListeners()

                    await Promise.race([
                        session.context.close(),
                        new Promise((resolve) => setTimeout(resolve, 2000)),
                    ])
                } catch (error) {
                    logger.error(`Error closing session ${key}:`, error)
                }
            }
        )

        await Promise.all(closePromises)
        this.activeSessions.clear()
    }

    /**
     * Close browser with timeout protection
     */
    private async closeBrowser(): Promise<void> {
        if (!this.browser) return

        try {
            await Promise.race([
                this.browser.close(),
                new Promise((resolve) => setTimeout(resolve, 2000)),
            ])
        } catch (error) {
            logger.error('Error closing browser:', error)
        } finally {
            this.browser = null
        }
    }
}