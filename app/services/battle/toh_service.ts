import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import { BrowserContext, Page } from 'playwright'

@inject()
export default class TohService {
  private readonly selectors = {
    // Pre-battle
    takePartBtn: 'a.ubtn.green:has-text("Take part")',
    takePartDisabled: 'span.ubtn.grey:has-text("Take part")',
    requirementText: 'div.cntr.small.grey1:has-text("Participation requires")',
    refreshBtn: 'a.ubtn.green:has-text("Refresh")',
    signedUpText: 'text=You have successfully signed up for the battle',
    tournamentTimer: '#timer_tournament_start',
    // Battle
    hpBar: 'div.prg-green',
    actionCooldown: '#progressBar',
    battleLog: 'div.mb10.mlr10.lwhite.lft div.small',
    resultPage: 'text=Results',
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
      logger.error(`[TOH] Error: ${message}`)
    } finally {
      await page.close()
    }
  }

  private async executeLoop(page: Page): Promise<void> {
    while (true) {
      // 1. Cannot join: Exit if requirements not met
      if (await this.handleCannotJoin(page)) break

      // 2. Idle: Take part if available
      if (await this.handleIdleState(page)) continue

      // 3. Waiting: Refresh until started
      if (await this.handleWaitingState(page)) continue

      // 4. Result: Battle ended
      if (await this.handleResultState(page)) break

      // 5. Battle: Fight in progress
      if (await this.handleBattleState(page)) continue

      await page.waitForTimeout(500)
    }
  }

  private async handleCannotJoin(page: Page): Promise<boolean> {
    // Check if Take part button is grey/disabled
    const disabledBtn = page.locator(this.selectors.takePartDisabled)
    if (!(await disabledBtn.isVisible())) return false

    // Get requirement text if available
    const reqText = page.locator(this.selectors.requirementText)
    if (await reqText.isVisible()) {
      const text = await reqText.innerText().catch(() => '')
      logger.info(`[TOH] Cannot join: ${text.trim()}`)
    } else {
      logger.info('[TOH] Cannot join tournament (requirements not met)')
    }

    return true
  }

  private async handleIdleState(page: Page): Promise<boolean> {
    const takePartBtn = page.locator(this.selectors.takePartBtn)

    if (!(await takePartBtn.isVisible())) return false

    logger.info('[TOH] Clicking "Take part"...')
    await takePartBtn.click()
    await page.waitForLoadState('domcontentloaded')

    return true
  }

  private async handleWaitingState(page: Page): Promise<boolean> {
    const refreshBtn = page.locator(this.selectors.refreshBtn)
    if (!(await refreshBtn.isVisible())) return false

    // Log timer if available
    const remainingTime = await this.getTimerText(page)
    if (remainingTime) {
      logger.info(`[TOH] Waiting... ${remainingTime}`)
    }

    // Wait random 5-10 seconds before refresh
    const waitMs = this.getRandomWait()
    logger.info(`[TOH] Refreshing in ${Math.round(waitMs / 1000)}s...`)
    await page.waitForTimeout(waitMs)

    // Click refresh if still visible
    if (!(await refreshBtn.isVisible())) {
      logger.info('[TOH] State changed during wait')
      return false
    }

    try {
      await Promise.race([refreshBtn.click({ timeout: 2000 }), page.waitForTimeout(2000)])
      await page.waitForLoadState('domcontentloaded', { timeout: 5000 })
      logger.info('[TOH] Refreshed')
      return true
    } catch {
      logger.error('[TOH] Refresh failed')
      return false
    }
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

    logger.info(
      `[TOH] HP: ${stats.hpPct}%, CD: ${stats.cooldownPct}%, DMG: ${stats.damageTaken} | Heal: ${skills.hasHeal}, Dodge: ${skills.hasDodge}`
    )

    if (stats.hpPct <= this.config.hpHealThreshold && skills.hasHeal) {
      logger.info(`[TOH] Critical HP! Healing...`)
      return await this.safeClickAction(page, 'Healing')
    }

    if (stats.damageTaken >= this.config.dodgeThreshold && skills.hasDodge) {
      logger.info(`[TOH] Under attack! Dodging...`)
      return await this.safeClickAction(page, 'Dodge')
    }

    if (stats.cooldownPct >= this.config.attackCooldownReady) {
      logger.info(`[TOH] Attacking...`)
      return await this.safeClickAction(page, 'Attack')
    }

    await page.waitForTimeout(500)
    return true
  }

  private async handleResultState(page: Page): Promise<boolean> {
    const hasResults = await page.locator(this.selectors.resultPage).first().isVisible()
    if (!hasResults) return false

    logger.info('[TOH] Tournament battle completed!')
    return true
  }

  private async getTimerText(page: Page): Promise<string | null> {
    const timer = page.locator(this.selectors.tournamentTimer)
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
