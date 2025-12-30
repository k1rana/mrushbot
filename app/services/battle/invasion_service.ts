import { userLogger } from '#services/utils/user_logger'
import { BrowserContext, Page } from 'playwright'
import TimerParserService from '../utils/timer_parser.js'

/**
 * InvasionService handles the full automation of the daily Invasion event.
 *
 * Invasion Flow:
 * 1. Join squad (pre-17:00)
 * 2. Wait for battle start
 * 3. Round 1 - Battle the horde
 * 4. Choose direction (West/East) for wagon chase
 * 5. Wait for wagon chase
 * 6. Round 2 - Attack wagons
 * 7. Collect Round 2 reward
 * 8. Join Round 3 (Battle for Treasury)
 * 9. Round 3 - PvP battle
 * 10. Collect final reward
 */
export default class InvasionService {
  private readonly invasionUrl = 'https://mrush.net/invasion'

  private readonly selectors = {
    // Join/Wait states
    joinSquadBtn: 'a.ubtn.green:has-text("Join squad")',
    joinedText: 'text=You have joined the squad',
    refreshBtn: 'a.ubtn.green:has-text("Refresh")',
    battleTimer: '#timer_invasion_start',

    // Round 1 Battle
    battleAttackBtn: 'a.ubtn.red:has-text("Attack")',
    enemyDefeatedText: 'text=Enemy defeated!',
    progressBar: '#progressBar',

    // Direction choice (West/East)
    directionWest: 'a.ubtn.green:has-text("West")',
    directionEast: 'a.ubtn.green:has-text("East")',
    directionWagonsRetreating: 'text=Wagons with loot are retreating',

    // Wagon chase wait
    chaseWillStart: 'text=Chase will start in',
    wagonTimer: '#timer_invasion_wagon_active',
    wagonTimerAlt: '#timer_invasion_wagon_start',

    // Round 2 - Wagon fight
    wagonFightTitle: '.ribbon:has-text("Wagon Fight")',
    wagonAttackBtn: 'a.ubtn:has-text("Attack")',
    wagonImage: 'img[src*="wagon.png"]',
    retreatingWagonsText: 'text=Retreating wagons:',
    allWagonsCaptured: 'text=All wagons have been captured',

    // After wagon (results + Round 3 join)
    collectRewardBtn: 'a.ubtn.green:has-text("Collect Reward")',
    treasuryTimer: '#timer_invasion_chest_start',
    treasuryTitle: '.ribbon:has-text("Battle for Treasury")',
    joinTreasuryBtn: 'a.ubtn.green:has-text("Join")',

    // Round 3 - Treasury PvP battle
    remainingPlayersText: 'text=Remaining Players:',
    pvpAttackBtn: 'a.ubtn:has-text("Attack")',
    pvpDodgeBtn: 'a.ubtn:has-text("Dodge")',
    newTargetBtn: 'a.ubtn:has-text("New Target")',

    // Final results
    yourResultsText: 'text=Your results:',
    enemiesKilledText: 'text=Enemies killed:',
    nextBattleTimer: 'text=Battle will begin in:',

    // Player HP bar (for monitoring health)
    playerHpBar: '#invasion_player, #invasion_enemy_player2',
    playerHpGreen: 'div.prg-green',
  } as const

  private readonly config = {
    maxWaitTime: 15 * 60 * 1000, // 15 minutes max wait
    refreshInterval: 5000, // 5 seconds between refreshes when waiting
    battleActionDelay: 500, // Delay after battle actions
    cooldownReadyPct: 90, // Attack when cooldown bar is 90%+ filled
  } as const

  async run(context: BrowserContext): Promise<void> {
    const page = await context.newPage()

    try {
      userLogger.info(page, '[INVASION] Starting invasion automation...')
      await page.goto(this.invasionUrl)
      await page.waitForLoadState('domcontentloaded')

      await this.executeInvasionLoop(page)
    } catch (error) {
      userLogger.error(page, `[INVASION] Error: ${error?.message}`)
    } finally {
      await page.close()
    }
  }

  private async executeInvasionLoop(page: Page): Promise<void> {
    let loopCount = 0
    const maxLoops = 500 // Safety limit

    while (loopCount < maxLoops) {
      loopCount++

      try {
        // Check each state in order of priority

        // 1. Final state - Invasion completed (next day timer visible with no active elements)
        if (await this.isInvasionComplete(page)) {
          userLogger.info(page, '[INVASION] Invasion completed for today.')
          break
        }

        // 2. Collect reward if available
        if (await this.handleCollectReward(page)) {
          continue
        }

        // 3. Join squad if not joined
        if (await this.handleJoinSquad(page)) {
          continue
        }

        // 4. Wait for battle to start
        if (await this.handleWaitingForBattle(page)) {
          continue
        }

        // 5. Round 1 - Battle the horde
        if (await this.handleHordeBattle(page)) {
          continue
        }

        // 6. Direction choice after Round 1
        if (await this.handleDirectionChoice(page)) {
          continue
        }

        // 7. Wait for wagon chase
        if (await this.handleWaitForWagonChase(page)) {
          continue
        }

        // 8. Round 2 - Wagon fight
        if (await this.handleWagonFight(page)) {
          continue
        }

        // 9. Join Round 3 (Treasury Battle)
        if (await this.handleJoinTreasury(page)) {
          continue
        }

        // 10. Round 3 - Treasury PvP battle
        if (await this.handleTreasuryBattle(page)) {
          continue
        }

        // If no state matched, wait and refresh
        userLogger.info(page, '[INVASION] Unknown state, refreshing page...')
        await page.waitForTimeout(2000)
        await page.goto(this.invasionUrl)
        await page.waitForLoadState('domcontentloaded')
      } catch (error) {
        userLogger.error(page, `[INVASION] Loop error: ${error?.message}`)
        await page.waitForTimeout(1000)
      }
    }

    userLogger.info(page, `[INVASION] Loop ended after ${loopCount} iterations.`)
  }

  private async isInvasionComplete(page: Page): Promise<boolean> {
    // 1. If we have rewards to collect, we are not done
    const hasCollectBtn = await page
      .locator(this.selectors.collectRewardBtn)
      .first()
      .isVisible()
      .catch(() => false)

    if (hasCollectBtn) return false

    // 2. Check header timer for long duration (next event)
    const timerLocator = page.locator(this.selectors.battleTimer).first() // Note: reusing battleTimer selector which is #timer_invasion_start
    if (!(await timerLocator.isVisible().catch(() => false))) {
      return false
    }

    const timerTextRaw = await timerLocator.innerText().catch(() => '')
    const timerText = timerTextRaw.trim()
    // Format: "2d 10m", "21h 46m", "8m 2s", "45s", etc.

    if (timerText.includes('Battle will begin in:')) {
      const timerParser = new TimerParserService()

      // If more than 30 minutes remaining, skip - battle is too far away
      if (!timerParser.isWithinThreshold(timerText, 30)) {
        userLogger.info(page, `[INVASION] Battle too far away (${timerText}), skipping...`)
        return true
      }
    }

    return false
  }

  private async handleJoinSquad(page: Page): Promise<boolean> {
    const joinBtn = page.locator(this.selectors.joinSquadBtn).first()
    if (!(await joinBtn.isVisible().catch(() => false))) return false

    userLogger.info(page, '[INVASION] Joining squad...')
    await joinBtn.click()
    await page.waitForLoadState('domcontentloaded')
    return true
  }

  private async handleWaitingForBattle(page: Page): Promise<boolean> {
    const hasJoinedText = await page
      .locator(this.selectors.joinedText)
      .first()
      .isVisible()
      .catch(() => false)
    const hasTimer = await page
      .locator(this.selectors.battleTimer)
      .first()
      .isVisible()
      .catch(() => false)

    if (!hasJoinedText && !hasTimer) return false

    // Check if there's no active battle
    const hasAttackBtn = await page
      .locator(this.selectors.battleAttackBtn)
      .first()
      .isVisible()
      .catch(() => false)
    if (hasAttackBtn) return false

    const refreshBtn = page.locator(this.selectors.refreshBtn).first()
    if (!(await refreshBtn.isVisible().catch(() => false))) return false

    userLogger.info(page, '[INVASION] Waiting for battle to start...')
    await page.waitForTimeout(this.config.refreshInterval)

    // Refresh the page
    await refreshBtn.click().catch(async () => {
      await page.goto(this.invasionUrl)
    })
    await page.waitForLoadState('domcontentloaded')
    return true
  }

  private async handleHordeBattle(page: Page): Promise<boolean> {
    // Check if we're in Round 1 (battle against horde)
    const hasAttackBtn = await page
      .locator(this.selectors.battleAttackBtn)
      .first()
      .isVisible()
      .catch(() => false)

    if (!hasAttackBtn) return false

    // Avoid wagon fight or treasury battle
    const isWagonFight = await page
      .locator(this.selectors.wagonFightTitle)
      .first()
      .isVisible()
      .catch(() => false)
    const isTreasuryBattle = await page
      .locator(this.selectors.treasuryTitle)
      .first()
      .isVisible()
      .catch(() => false)

    if (isWagonFight || isTreasuryBattle) return false

    // Wait for cooldown if needed
    const cooldownReady = await this.isCooldownReady(page)
    if (!cooldownReady) {
      await page.waitForTimeout(this.config.battleActionDelay)
      return true
    }

    userLogger.info(page, '[INVASION] [Round 1] Attacking horde...')
    await this.clickVisibleAttackButton(page)
    await page.waitForLoadState('domcontentloaded')
    return true
  }

  private async handleDirectionChoice(page: Page): Promise<boolean> {
    const hasDirectionChoice = await page
      .locator(this.selectors.directionWagonsRetreating)
      .first()
      .isVisible()
      .catch(() => false)

    if (!hasDirectionChoice) return false

    // Check wagon counts and choose the one with more wagons
    const westBtn = page.locator(this.selectors.directionWest).first()
    const eastBtn = page.locator(this.selectors.directionEast).first()

    const westVisible = await westBtn.isVisible().catch(() => false)
    const eastVisible = await eastBtn.isVisible().catch(() => false)

    if (!westVisible && !eastVisible) return false

    // Default to West (could be improved to parse wagon counts)
    userLogger.info(page, '[INVASION] Choosing direction: West')
    if (westVisible) {
      await westBtn.click()
    } else if (eastVisible) {
      await eastBtn.click()
    }
    await page.waitForLoadState('domcontentloaded')
    return true
  }

  private async handleWaitForWagonChase(page: Page): Promise<boolean> {
    const hasChaseTimer = await page
      .locator(this.selectors.chaseWillStart)
      .first()
      .isVisible()
      .catch(() => false)
    const hasWagonTimer = await page
      .locator(this.selectors.wagonTimer)
      .first()
      .isVisible()
      .catch(() => false)

    if (!hasChaseTimer && !hasWagonTimer) return false

    const refreshBtn = page.locator(this.selectors.refreshBtn).first()
    if (!(await refreshBtn.isVisible().catch(() => false))) return false

    userLogger.info(page, '[INVASION] Waiting for wagon chase to start...')
    await page.waitForTimeout(this.config.refreshInterval)

    await refreshBtn.click().catch(async () => {
      await page.goto(this.invasionUrl)
    })
    await page.waitForLoadState('domcontentloaded')
    return true
  }

  private async handleWagonFight(page: Page): Promise<boolean> {
    const isWagonFight = await page
      .locator(this.selectors.wagonFightTitle)
      .first()
      .isVisible()
      .catch(() => false)
    const hasRetreatingWagons = await page
      .locator(this.selectors.retreatingWagonsText)
      .first()
      .isVisible()
      .catch(() => false)

    if (!isWagonFight && !hasRetreatingWagons) return false

    // Check if wagons are captured
    const allCaptured = await page
      .locator(this.selectors.allWagonsCaptured)
      .first()
      .isVisible()
      .catch(() => false)
    if (allCaptured) {
      userLogger.info(page, '[INVASION] [Round 2] All wagons captured!')
      return false // Let collectReward handler take over
    }

    // Wait for cooldown
    const cooldownReady = await this.isCooldownReady(page)
    if (!cooldownReady) {
      await page.waitForTimeout(this.config.battleActionDelay)
      return true
    }

    userLogger.info(page, '[INVASION] [Round 2] Attacking wagon...')
    await this.clickVisibleAttackButton(page)
    await page.waitForLoadState('domcontentloaded')
    return true
  }

  private async handleCollectReward(page: Page): Promise<boolean> {
    const collectBtn = page.locator(this.selectors.collectRewardBtn).first()
    if (!(await collectBtn.isVisible().catch(() => false))) return false

    userLogger.info(page, '[INVASION] Collecting reward...')
    await collectBtn.click()
    await page.waitForLoadState('domcontentloaded')
    return true
  }

  private async handleJoinTreasury(page: Page): Promise<boolean> {
    const hasTreasuryTimer = await page
      .locator(this.selectors.treasuryTimer)
      .first()
      .isVisible()
      .catch(() => false)
    const hasTreasuryTitle = await page
      .locator(this.selectors.treasuryTitle)
      .first()
      .isVisible()
      .catch(() => false)

    if (!hasTreasuryTimer && !hasTreasuryTitle) return false

    const joinBtn = page.locator(this.selectors.joinTreasuryBtn).first()
    if (await joinBtn.isVisible().catch(() => false)) {
      userLogger.info(page, '[INVASION] Joining Battle for Treasury...')
      await joinBtn.click()
      await page.waitForLoadState('domcontentloaded')
      return true
    }

    // If no join button but timer visible, wait
    const refreshBtn = page.locator(this.selectors.refreshBtn).first()
    if (await refreshBtn.isVisible().catch(() => false)) {
      userLogger.info(page, '[INVASION] Waiting for Treasury Battle...')
      await page.waitForTimeout(this.config.refreshInterval)
      await refreshBtn.click().catch(async () => {
        await page.goto(this.invasionUrl)
      })
      await page.waitForLoadState('domcontentloaded')
      return true
    }

    return false
  }

  private async handleTreasuryBattle(page: Page): Promise<boolean> {
    const isTreasuryBattle = await page
      .locator(this.selectors.treasuryTitle)
      .first()
      .isVisible()
      .catch(() => false)
    const hasRemainingPlayers = await page
      .locator(this.selectors.remainingPlayersText)
      .first()
      .isVisible()
      .catch(() => false)

    if (!isTreasuryBattle && !hasRemainingPlayers) return false

    // Check if attack button is visible
    const hasAttackBtn = await page
      .locator(this.selectors.pvpAttackBtn)
      .first()
      .isVisible()
      .catch(() => false)
    if (!hasAttackBtn) return false

    // Wait for cooldown
    const cooldownReady = await this.isCooldownReady(page)
    if (!cooldownReady) {
      await page.waitForTimeout(this.config.battleActionDelay)
      return true
    }

    userLogger.info(page, '[INVASION] [Round 3] Attacking in Treasury Battle...')
    await this.clickVisibleAttackButton(page)
    await page.waitForLoadState('domcontentloaded')
    return true
  }

  private async isCooldownReady(page: Page): Promise<boolean> {
    const progressBar = page.locator(this.selectors.progressBar)

    if (!(await progressBar.isVisible().catch(() => false))) {
      return true // No cooldown bar = ready
    }

    const style = (await progressBar.getAttribute('style')) || ''
    const match = style.match(/width\s*:\s*([\d.]+)%/i)
    const pct = match ? Number.parseFloat(match[1]) : 0

    return pct >= this.config.cooldownReadyPct
  }

  private async clickVisibleAttackButton(page: Page): Promise<void> {
    // Use page.evaluate to find and click the first visible Attack button
    // This handles the CSS-controlled visibility of multiple attack buttons
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('a.ubtn')) as HTMLAnchorElement[]

      const targetBtn = buttons.find((btn) => {
        const text = btn.innerText.trim()
        if (!text.includes('Attack')) return false

        const style = window.getComputedStyle(btn)
        return (
          style.display !== 'none' && style.visibility !== 'hidden' && btn.offsetParent !== null
        )
      })

      if (targetBtn) {
        targetBtn.click()
      }
    })
  }
}
