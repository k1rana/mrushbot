import { inject } from '@adonisjs/core'
import { userLogger } from '#services/utils/user_logger'
import { BrowserContext, Page } from 'playwright'
import TimerParserService from '../utils/timer_parser.js'

@inject()
export default class TohService {
  private readonly selectors = {
    // Pre-battle states
    takePartBtn: 'a.ubtn.green:has-text("Take part")',
    takePartDisabled: 'span.ubtn.grey:has-text("Take part")',
    requirementText: 'div.cntr.small.grey1',
    refreshBtn: 'a.ubtn.green:has-text("Refresh")',
    signedUpText: 'text=You have successfully signed up for the battle',
    tournamentTimer: '#timer_tournament_start',

    // Stage/round waiting
    stageWaitTimer: '#timer_tournament_wait',
    stageBeginning: 'span.win',
    waitingForBattles: 'text=Please wait for all battles to end',
    battlesUnderway: 'text=Battles underway',

    // Battle
    hpBar: 'div.prg-green',
    actionCooldown: '#progressBar',
    battleLog: 'div.mb10.mlr10.lwhite.lft div.small',
    playersInBattle: 'text=Players in battle',

    // Result states
    claimRewardBtn: 'a.ubtn.green:has-text("Claim reward")',
    didNotPass: 'text=Your hero did not pass',
    proceedFurther: 'text=proceed further',

    // Final
    winner: 'div.cntr.mb5.win:has-text("Winner")',
  } as const

  private readonly config = {
    refreshMinMs: 5000,
    refreshMaxMs: 10000,
    hpHealThreshold: 40,
    attackCooldownReady: 50,
    dodgeThreshold: 2,
  } as const

  async run(context: BrowserContext): Promise<void> {
    const page = await context.newPage()

    try {
      await page.goto('https://mrush.net/tournament')
      await page.waitForLoadState('domcontentloaded')

      await this.executeLoop(page)
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      userLogger.error(page, `[TOH] Error: ${message}`)
    } finally {
      await page.close()
    }
  }

  private async executeLoop(page: Page): Promise<void> {
    while (true) {
      // 1. Cannot join: Exit if requirements not met
      if (await this.handleCannotJoin(page)) break

      // 2. Tournament completed: Show final results and exit
      if (await this.handleTournamentCompleted(page)) break

      // 3. Defeated: Claim reward and exit
      if (await this.handleDefeatState(page)) break

      // 4. Idle: Take part if available
      if (await this.handleIdleState(page)) continue

      // 5. Waiting (signed up): Refresh until started
      if (await this.handleWaitingState(page)) continue

      // 6. Stage waiting (1/4 final, semi, final beginning): Refresh until battle
      if (await this.handleStageWaiting(page)) continue

      // 7. Waiting for other battles to end: Refresh
      if (await this.handleWaitingNextRound(page)) continue

      // 8. Battle: Fight in progress
      if (await this.handleBattleState(page)) continue

      await page.waitForTimeout(500)
    }
  }

  private async handleCannotJoin(page: Page): Promise<boolean> {
    const disabledBtn = page.locator(this.selectors.takePartDisabled)
    if (!(await disabledBtn.isVisible())) return false

    // Check if it's a novice tournament restriction (not a real blocker)
    const noviceText = await page.locator('text=Just for novices').isVisible()
    if (noviceText) {
      userLogger.info(page, '[TOH] Novice tournament - attributes too high, skipping')
      return true
    }

    // Get requirement text if available
    const reqText = page.locator(this.selectors.requirementText)
    if (await reqText.isVisible()) {
      const text = await reqText.innerText().catch(() => '')
      if (text.includes('requires')) {
        userLogger.info(page, `[TOH] Cannot join: ${text.trim()}`)
        return true
      }
    }

    return false
  }

  private async handleIdleState(page: Page): Promise<boolean> {
    const takePartBtn = page.locator(this.selectors.takePartBtn)

    if (!(await takePartBtn.isVisible())) return false

    userLogger.info(page, '[TOH] Clicking "Take part"...')
    await takePartBtn.click()
    await page.waitForLoadState('domcontentloaded')

    return true
  }

  private async handleWaitingState(page: Page): Promise<boolean> {
    // Check if signed up and waiting for tournament to start
    const signedUp = await page.locator(this.selectors.signedUpText).isVisible()
    const refreshBtn = page.locator(this.selectors.refreshBtn)

    if (!signedUp && !(await refreshBtn.isVisible())) return false

    // Must have tournament start timer (not stage wait timer)
    const hasStartTimer = await page.locator(this.selectors.tournamentTimer).isVisible()
    if (!hasStartTimer) return false

    // Log timer if available
    const remainingTime = await this.getTimerText(page, this.selectors.tournamentTimer)
    if (remainingTime) {
      const timerParser = new TimerParserService()

      // Sign up only available 15 min before battle - skip if too far
      if (!timerParser.isWithinThreshold(remainingTime, 15)) {
        userLogger.info(page, `[TOH] Battle too far away (${remainingTime}), skipping...`)
        return false // Return false to exit loop
      }

      userLogger.info(page, `[TOH] Waiting for tournament... ${remainingTime}`)
    }

    return await this.refreshAndWait(page)
  }

  private async handleStageWaiting(page: Page): Promise<boolean> {
    // Check for stage beginning text (1/4 final, semi-final, final)
    const stageTimer = page.locator(this.selectors.stageWaitTimer)
    if (!(await stageTimer.isVisible())) return false

    const stageText = await page
      .locator(this.selectors.stageBeginning)
      .first()
      .innerText()
      .catch(() => '')
    const timerText = await this.getTimerText(page, this.selectors.stageWaitTimer)

    userLogger.info(page, `[TOH] ${stageText} is beginning! ${timerText || ''}`)

    return await this.refreshAndWait(page)
  }

  private async handleWaitingNextRound(page: Page): Promise<boolean> {
    // Check for "Please wait for all battles to end"
    const waitingText = await page.locator(this.selectors.waitingForBattles).isVisible()
    const battlesUnderway = await page.locator(this.selectors.battlesUnderway).isVisible()

    if (!waitingText && !battlesUnderway) return false

    userLogger.info(page, '[TOH] Waiting for other battles to end...')

    return await this.refreshAndWait(page)
  }

  private async handleDefeatState(page: Page): Promise<boolean> {
    const claimBtn = page.locator(this.selectors.claimRewardBtn)
    if (!(await claimBtn.isVisible())) return false

    userLogger.info(page, '[TOH] Eliminated - claiming reward and exiting...')
    await claimBtn.click()
    await page.waitForLoadState('domcontentloaded')

    return true
  }

  private async handleTournamentCompleted(page: Page): Promise<boolean> {
    // Check for winner announcement (tournament fully completed)
    const hasWinner = await page.locator(this.selectors.winner).isVisible()
    if (!hasWinner) return false

    // No claim button means we already claimed or just spectating
    const claimBtn = page.locator(this.selectors.claimRewardBtn)
    if (await claimBtn.isVisible()) return false

    userLogger.info(page, '[TOH] Tournament completed!')
    return true
  }

  private async handleBattleState(page: Page): Promise<boolean> {
    const cooldownBar = page.locator(this.selectors.actionCooldown)
    if (!(await cooldownBar.isVisible())) return false

    const stats = await this.getBattleStats(page, cooldownBar)

    if (stats.cooldownPct < this.config.attackCooldownReady) {
      await page.waitForTimeout(500)
      return true
    }

    const skills = await this.getAvailableSkills(page)

    userLogger.info(
      page,
      `[TOH] HP: ${stats.hpPct}%, CD: ${stats.cooldownPct}%, DMG: ${stats.damageTaken} | Heal: ${skills.hasHeal}, Dodge: ${skills.hasDodge}`
    )

    if (stats.hpPct <= this.config.hpHealThreshold && skills.hasHeal) {
      userLogger.info(page, '[TOH] Critical HP! Healing...')
      return await this.safeClickAction(page, 'Healing')
    }

    if (stats.damageTaken >= this.config.dodgeThreshold && skills.hasDodge) {
      userLogger.info(page, '[TOH] Under attack! Dodging...')
      return await this.safeClickAction(page, 'Dodge')
    }

    if (stats.cooldownPct >= this.config.attackCooldownReady) {
      userLogger.info(page, '[TOH] Attacking...')
      return await this.safeClickAction(page, 'Attack')
    }

    await page.waitForTimeout(500)
    return true
  }

  private async refreshAndWait(page: Page): Promise<boolean> {
    const refreshBtn = page.locator(this.selectors.refreshBtn)
    if (!(await refreshBtn.isVisible())) return false

    const waitMs = this.getRandomWait()
    userLogger.info(page, `[TOH] Refreshing in ${Math.round(waitMs / 1000)}s...`)
    await page.waitForTimeout(waitMs)

    if (!(await refreshBtn.isVisible())) {
      userLogger.info(page, '[TOH] State changed during wait')
      return false
    }

    try {
      await Promise.race([refreshBtn.click({ timeout: 2000 }), page.waitForTimeout(2000)])
      await page.waitForLoadState('domcontentloaded', { timeout: 5000 })
      userLogger.info(page, '[TOH] Refreshed')
      return true
    } catch {
      userLogger.error(page, '[TOH] Refresh failed')
      return false
    }
  }

  private async getTimerText(page: Page, selector: string): Promise<string | null> {
    const timer = page.locator(selector)
    if (await timer.isVisible()) {
      return await timer.innerText().catch(() => null)
    }
    return null
  }

  private getRandomWait(): number {
    return (
      this.config.refreshMinMs +
      Math.floor(Math.random() * (this.config.refreshMaxMs - this.config.refreshMinMs))
    )
  }

  private async getBattleStats(
    page: Page,
    cooldownBar: ReturnType<Page['locator']>
  ): Promise<{ hpPct: number; cooldownPct: number; damageTaken: number }> {
    const cooldownStyle = (await cooldownBar.getAttribute('style')) || ''
    const cooldownPct = this.extractWidthPercentage(cooldownStyle)

    const hpBars = page.locator(this.selectors.hpBar)
    let hpPct = 100
    if ((await hpBars.count()) > 0) {
      const playerHpStyle = (await hpBars.last().getAttribute('style')) || ''
      hpPct = this.extractWidthPercentage(playerHpStyle)
    }

    const logs = await page.locator(this.selectors.battleLog).allInnerTexts()
    const damageTaken = logs.filter((t) => t.toLowerCase().includes('attacked you')).length

    return { hpPct, cooldownPct, damageTaken }
  }

  private async getAvailableSkills(page: Page): Promise<{ hasHeal: boolean; hasDodge: boolean }> {
    const hasHeal = await this.isSkillAvailable(page, 'Healing')
    const hasDodge = await this.isSkillAvailable(page, 'Dodge')
    return { hasHeal, hasDodge }
  }

  private async isSkillAvailable(page: Page, skillName: string): Promise<boolean> {
    return await page.evaluate((textToFind) => {
      const buttons = Array.from(document.querySelectorAll('a.ubtn')) as HTMLAnchorElement[]

      const targetBtn = buttons.find((btn) => {
        const text = btn.innerText.trim()
        if (!text.includes(textToFind) || text.includes('sec.')) return false

        const style = window.getComputedStyle(btn)
        return (
          style.display !== 'none' && style.visibility !== 'hidden' && btn.offsetParent !== null
        )
      })

      return !!targetBtn
    }, skillName)
  }

  private extractWidthPercentage(styleString: string): number {
    const match = styleString.match(/width\s*:\s*([\d.]+)%/i)
    return match ? Number.parseFloat(match[1]) : 0
  }

  private async safeClickAction(page: Page, actionText: string): Promise<boolean> {
    return await page.evaluate((textToFind) => {
      const buttons = Array.from(document.querySelectorAll('a.ubtn')) as HTMLAnchorElement[]

      const targetBtn = buttons.find((btn) => {
        const text = btn.innerText.trim()
        if (!text.includes(textToFind) || text.includes('sec.')) return false

        const style = window.getComputedStyle(btn)
        return (
          style.display !== 'none' && style.visibility !== 'hidden' && btn.offsetParent !== null
        )
      })

      if (targetBtn) {
        ;(targetBtn as HTMLElement).click()
        return true
      }

      return false
    }, actionText)
  }
}
