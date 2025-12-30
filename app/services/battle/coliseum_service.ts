import { inject } from '@adonisjs/core'
import logger from '@adonisjs/core/services/logger'
import config from '@adonisjs/core/services/config'
import { BrowserContext, Page } from 'playwright'
import TaskService from '#services/progression/task_service'
import userConfig from '#services/core/user_config'

@inject()
export default class ColiseumService {
  constructor(private readonly taskService: TaskService) {}

  private readonly selectors = {
    newMatchBtn: 'a.ubtn.green:has-text("New Match")',
    refreshBtn: 'a:has-text("Refresh")',
    queueText: 'div:has-text("Queue:")',
    killedText: 'text=Your character is dead',
    startTimer: '#timer_pvp_start',
    hpBar: 'div.prg-green',
    actionCooldown: '#progressBar',
    battleLog: 'div.mb10.mlr10.lwhite.lft div.small',
    resultPage: 'text=Results',
    killedState: 'div.lose:has-text("killed")',
  } as const

  private readonly config = {
    hpHealThreshold: 40,
    attackCooldownReady: 50,
    dodgeThreshold: 2,
    maxIterations: 3,
    waitBeforeRefreshMin: 3000,
    waitBeforeRefreshMax: 7000,
  } as const

  async runUntilComplete(context: BrowserContext): Promise<void> {
    const username = context.__ctxUser!
    const maxIterations = config.get<number>('automation.coliseum.maxIterations', 2)
    const limitedByQuest = await userConfig.get<boolean>(username, 'coliseum.limitedByQuest')
    let currentIteration = 0

    while (currentIteration < maxIterations) {
      const page = await context.newPage()
      try {
        currentIteration++

        if (limitedByQuest) {
          const isAvailable = await this.isTaskAvailable(page)
          if (!isAvailable) {
            logger.info('Coliseum tasks unavailable or on cooldown.')
            await page.close()
            break
          }
        }

        logger.info(`Starting coliseum battles... (iteration ${currentIteration}/${maxIterations})`)
        await this.executeBattleLoop(page)
        await page.close()
      } catch (error) {
        logger.error(`Coliseum service error: ${error?.message}`)
        break
      } finally {
        await page.close()
      }
    }

    logger.info('Coliseum service completed.')
  }

  private async isTaskAvailable(page: Page): Promise<boolean> {
    const winTaskAvailable = await this.taskService.checkDailyTask(
      { hasTitle: 'Win', maxProgress: 2 },
      page
    )
    if (winTaskAvailable) return true

    const battleTaskAvailable = await this.taskService.checkDailyTask(
      { hasTitle: '6 battles', maxProgress: 6 },
      page
    )
    return battleTaskAvailable
  }

  private async executeBattleLoop(page: Page): Promise<void> {
    let battleQueued = false

    await page.goto('https://mrush.net/pvp')

    while (true) {
      // 5. Result: Battle ended (only if battle was queued)
      if (battleQueued && (await this.handleResultState(page))) {
        battleQueued = false
        break
      }

      // 1. Idle: Start new match
      if (await this.handleIdleState(page)) {
        battleQueued = true
        await page.waitForTimeout(1000)
        continue
      }

      // 2. Queue/Killed: Wait and refresh
      if (await this.handleWaitingState(page)) continue

      // 3. Countdown: Match found, waiting to start
      if (await this.handleCountdownState(page)) continue

      // 4. Battle: Fight in progress
      if (await this.handleBattleState(page)) continue

      await page.waitForTimeout(500)
    }
  }

  private async handleIdleState(page: Page): Promise<boolean> {
    const newMatchBtn = page.locator(this.selectors.newMatchBtn)

    if (!(await newMatchBtn.isVisible())) return false

    logger.info('Starting new match...')
    await newMatchBtn.click()
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})

    return true
  }

  private async handleWaitingState(page: Page): Promise<boolean> {
    const refreshBtn = page.locator(this.selectors.refreshBtn)
    if (!(await refreshBtn.isVisible())) return false

    const isQueue = await page
      .locator(this.selectors.queueText)
      .first()
      .isVisible()
      .catch(() => false)
    const isKilled = await page
      .locator(this.selectors.killedText)
      .first()
      .isVisible()
      .catch(() => false)

    if (!isQueue && !isKilled) return false

    const state = isKilled ? 'killed' : 'queue'
    const waitMs = this.getRandomWait()
    logger.info(`Waiting (${state}): ${waitMs}ms before refresh...`)
    await page.waitForTimeout(waitMs)

    if (!(await refreshBtn.isVisible())) {
      logger.info('State changed during wait.')
      return false
    }

    try {
      await Promise.race([refreshBtn.click({ timeout: 2000 }), page.waitForTimeout(2000)])
      await page.waitForLoadState('domcontentloaded', { timeout: 5000 })
      logger.info('Refreshed.')
      return true
    } catch (error) {
      logger.error(`Refresh failed: ${error?.message}`)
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
      `[BATTLE] HP: ${stats.hpPct}%, CD: ${stats.cooldownPct}%, DMG: ${stats.damageTaken} | Heal: ${skills.hasHeal}, Dodge: ${skills.hasDodge}`
    )

    if (stats.hpPct <= this.config.hpHealThreshold && skills.hasHeal) {
      logger.info(`[ACTION] Critical HP! Healing...`)
      return await this.safeClickAction(page, 'Healing')
    }

    if (stats.damageTaken >= this.config.dodgeThreshold && skills.hasDodge) {
      logger.info(`[ACTION] Under attack! Dodging...`)
      return await this.safeClickAction(page, 'Dodge')
    }

    if (stats.cooldownPct >= this.config.attackCooldownReady) {
      logger.info(`[ACTION] Attacking...`)
      return await this.safeClickAction(page, 'Attack')
    }

    await page.waitForTimeout(500)
    return true
  }

  private async handleResultState(page: Page): Promise<boolean> {
    const hasResults = await page.locator(this.selectors.resultPage).first().isVisible()
    if (!hasResults) return false

    logger.info('Battle cycle completed.')
    return true
  }

  private getRandomWait(): number {
    return (
      this.config.waitBeforeRefreshMin +
      Math.floor(
        Math.random() * (this.config.waitBeforeRefreshMax - this.config.waitBeforeRefreshMin)
      )
    )
  }

  private async handleCountdownState(page: Page): Promise<boolean> {
    const timerElement = page.locator(this.selectors.startTimer)
    if (!(await timerElement.isVisible())) return false

    logger.info('Match countdown detected. Waiting...')
    await page.waitForTimeout(5000)

    return true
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
