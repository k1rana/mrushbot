import { userLogger } from '#services/utils/user_logger'
import { BrowserContext, Page } from 'playwright'

import TimerParserService from '../utils/timer_parser.js'

export default class TreasureIslandService {
  private readonly selectors = {
    // Join/Pre-battle
    takePartBtn: 'span:has-text("Take part")', // "Take part" button text
    takePartDisabled: 'span.ubtn.grey:has-text("Take part")',
    refreshBtn: 'a.ubtn.green:has-text("Refresh")',

    // Timers
    startTimeTimer: '#timer_clan_s_start', // "Battle begins in: ..."
    battleTimer: '#timer_clan_s_fight', // "Battle ends in: ..."
    waitTimer: '#timer_clan_s_wait', // "Battle starts in: ..." or "Respawn in: ..."

    // Ineligible
    notInClanMsg: 'text=You must be a clan member',

    // Battle Actions
    attackBtn: 'a.ubtn.red_no:has-text("Attack")',
    healBtn: 'a.ubtn.green_no:has-text("Healing")', // "Healing"
    dodgeBtn: 'a.ubtn.blue_no:has-text("Dodge")',
    newTargetBtn: 'a.ubtn.blue_no:has-text("New target")', // "New target"
    actionCooldown: '#progressBar',

    // Stats
    hpBar: '#damageBarUser',
    userHpGreenBar: '#damageBarUser >> xpath=.. >> .prg-green',

    // Results/Transitions
    collectRewardBtn: 'a.ubtn.green:has-text("Collect reward")',
    nextBtn: 'a.ubtn.green:has-text("Next")',
    winners: 'div.win:has-text("Winners")',

    // Battle/Round Titles
    battleOnBeach: 'text=Battle on the Beach',
    goldenTemple: 'text=Golden Temple',
  } as const

  private readonly config = {
    refreshMinMs: 5000,
    refreshMaxMs: 10000,
    healThresholdPct: 40, // Heal if HP < 40%
    startWindowMinutes: 15, // Can sign up 15 mins before
  } as const

  private timerParser = new TimerParserService()

  async run(context: BrowserContext): Promise<void> {
    const page = await context.newPage()
    try {
      await page.goto('https://mrush.mobi/clanSurvival')
    } catch (e) {
      userLogger.error(page, `[TREASURE_ISLAND] Error loading page: ${e}`)
      await page.close()
      return
    }

    // Basic loop
    try {
      await this.executeLoop(page)
    } catch (e) {
      userLogger.error(page, `[TREASURE_ISLAND] Error in loop: ${e}`)
    } finally {
      await page.close()
    }
  }

  private async executeLoop(page: Page): Promise<void> {
    let keepRunning = true
    let consecutiveErrors = 0

    while (keepRunning && consecutiveErrors < 5) {
      try {
        // Evaluate state
        const stateHandled =
          (await this.handleIneligibleState(page)) ||
          (await this.handleJoinState(page)) ||
          (await this.handleWaitingState(page)) || // Handles pre-battle and respawn waiting
          (await this.handleBattleState(page)) ||
          (await this.handleResultState(page))

        if (!stateHandled) {
          userLogger.info(page, '[TREASURE_ISLAND] Unknown state, waiting...')
          await this.refreshAndWait(page)
        }
        consecutiveErrors = 0
      } catch (error) {
        userLogger.error(page, `[TREASURE_ISLAND] Loop error: ${error}`)
        consecutiveErrors++
        await page.waitForTimeout(5000)
      }
    }
  }

  // --- State Handlers ---

  private async handleIneligibleState(page: Page): Promise<boolean> {
    if (await page.isVisible(this.selectors.notInClanMsg)) {
      userLogger.info(page, '[TREASURE_ISLAND] Not in a clan, cannot participate.')
      await page.waitForTimeout(60000)
      return true
    }
    return false
  }

  private async handleJoinState(page: Page): Promise<boolean> {
    // Check for "Take part" button
    const takePart = page.locator(this.selectors.takePartBtn).first()
    if (await takePart.isVisible()) {
      userLogger.info(page, '[TREASURE_ISLAND] "Take part" button found. Clicking...')
      await takePart.click()
      await page.waitForLoadState('domcontentloaded')
      return true
    }

    // Check if we are too early (timer > 15 mins)
    const startTimer = await this.getTimerText(page, this.selectors.startTimeTimer)
    if (startTimer) {
      // If > 15m, we can't join yet.
      if (!this.timerParser.isWithinThreshold(startTimer, this.config.startWindowMinutes)) {
        userLogger.info(
          page,
          `[TREASURE_ISLAND] Battle starts in ${startTimer}. Too early to join (Wait < ${this.config.startWindowMinutes}m).`
        )
        await page.waitForTimeout(60 * 1000) // 1 min wait
        return true
      }
      userLogger.info(
        page,
        `[TREASURE_ISLAND] Battle starts in ${startTimer}. Waiting for button...`
      )
      await this.refreshAndWait(page)
      return true
    }

    return false
  }

  private async handleWaitingState(page: Page): Promise<boolean> {
    // We check #timer_clan_s_wait
    const waitTimer = await this.getTimerText(page, this.selectors.waitTimer)
    if (waitTimer) {
      userLogger.info(page, `[TREASURE_ISLAND] Waiting (Respawn/Start): ${waitTimer}`)

      // If it's short, just wait it out
      const seconds = this.timerParser.parseToSeconds(waitTimer)
      if (seconds > 0 && seconds < 60) {
        await page.waitForTimeout((seconds + 1) * 1000)
        await page.reload()
      } else {
        await this.refreshAndWait(page)
      }
      return true
    }

    return false
  }

  private async handleBattleState(page: Page): Promise<boolean> {
    // Detect battle by presence of Attack button
    const attackBtn = page.locator(this.selectors.attackBtn)
    if (await attackBtn.isVisible()) {
      const hpPct = await this.getHpPercentage(page)
      const canHeal = await page.locator(this.selectors.healBtn).isVisible()

      if (hpPct < this.config.healThresholdPct && canHeal) {
        userLogger.info(page, `[TREASURE_ISLAND] HP Low (${hpPct}%). Healing.`)
        await page.locator(this.selectors.healBtn).click()
        await page.waitForLoadState('domcontentloaded')
        return true
      }

      const canDodge = await page.locator(this.selectors.dodgeBtn).isVisible()
      if (hpPct < 50 && canDodge) {
        userLogger.info(page, `[TREASURE_ISLAND] HP < 50% (${hpPct}%). Dodging.`)
        await page.locator(this.selectors.dodgeBtn).click()
        await page.waitForLoadState('domcontentloaded')
        return true
      }

      const cooldownWidth = await this.getStyleWidth(page, this.selectors.actionCooldown)

      if (cooldownWidth >= 95) {
        userLogger.info(page, '[TREASURE_ISLAND] Attacking target.')
        await attackBtn.click()
        await page.waitForLoadState('domcontentloaded')
        return true
      }

      await page.waitForTimeout(1000)
      return true
    }

    if (await page.locator(this.selectors.newTargetBtn).isVisible()) {
      userLogger.info(page, '[TREASURE_ISLAND] Target dead/invalid. Selecting new target.')
      await page.locator(this.selectors.newTargetBtn).click()
      await page.waitForLoadState('domcontentloaded')
      return true
    }

    return false
  }

  private async handleResultState(page: Page): Promise<boolean> {
    // "Collect reward"
    if (await page.locator(this.selectors.collectRewardBtn).isVisible()) {
      userLogger.info(page, '[TREASURE_ISLAND] Collecting reward.')
      await page.locator(this.selectors.collectRewardBtn).click()
      await page.waitForLoadState('domcontentloaded')
      return true
    }

    // "Next"
    if (await page.locator(this.selectors.nextBtn).isVisible()) {
      userLogger.info(page, '[TREASURE_ISLAND] Clicking Next.')
      await page.locator(this.selectors.nextBtn).click()
      await page.waitForLoadState('domcontentloaded')
      return true
    }

    return false
  }

  // --- Helpers ---

  private async refreshAndWait(page: Page): Promise<boolean> {
    const refreshBtn = page.locator(this.selectors.refreshBtn).first()
    if (await refreshBtn.isVisible()) {
      await refreshBtn.click()
      await page.waitForLoadState('domcontentloaded')
    } else {
      await page.reload()
    }

    await page.waitForTimeout(this.getRandomWait())
    return true
  }

  private getRandomWait(): number {
    return (
      Math.floor(Math.random() * (this.config.refreshMaxMs - this.config.refreshMinMs + 1)) +
      this.config.refreshMinMs
    )
  }

  private async getTimerText(page: Page, selector: string): Promise<string | null> {
    const el = page.locator(selector)
    if (await el.isVisible()) {
      return el.innerText()
    }
    return null
  }

  private async getHpPercentage(page: Page): Promise<number> {
    const userLabel = page.locator('span.win.tdn:has-text("You")')
    if ((await userLabel.count()) > 0) {
      const container = userLabel.locator('xpath=./ancestor::div[contains(@class, "wr8")]')
      const greenBar = container.locator('.prg-green')
      return await this.getStyleWidth(page, undefined, greenBar)
    }

    return 100 // Fallback
  }

  private async getStyleWidth(page: Page, selector?: string, locator?: any): Promise<number> {
    const el = locator || page.locator(selector!)
    if ((await el.count()) === 0) return 0

    const style = await el.getAttribute('style') // "width:98%;"
    if (style) {
      const match = style.match(/width:\s*(\d+)%/)
      if (match) {
        return Number.parseInt(match[1])
      }
    }
    return 0
  }
}
