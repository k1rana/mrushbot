import { inject } from '@adonisjs/core'
import { BaseCommand } from '@adonisjs/core/ace'
import ace from '@adonisjs/core/services/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import AuthCheck from '../auth/auth_check.js'
import PlaywrightService from '#services/core/playwright_service'

import AccountService from '#services/account/account_service'
import ArenaService from '#services/battle/arena_service'
import LairService from '#services/battle/lair_service'
import ClanLairService from '#services/battle/clan_lair_service'
import RaidService from '#services/battle/raid_service'
import InventoryService from '#services/progression/inventory_service'
import RarityShopService from '#services/progression/rarity_shop_service'
import TaskService from '#services/progression/task_service'
import SmartUpgradeService from '#services/progression/smart_upgrade/smart_upgrade_service'
import automationConfig from '#config/automation'
import { BrowserContext } from 'playwright'
import ColiseumService from '#services/battle/coliseum_service'
import EventService from '#services/event/event_service'
import pLimit from 'p-limit'

export default class AutomationRun extends BaseCommand {
  static commandName = 'automation:run'
  static description = 'Run the automation'

  static options: CommandOptions = {
    startApp: true,
  }

  private accounts: Array<{ username: string; password: string }> = []
  private accountService!: AccountService
  private playwrightService!: PlaywrightService
  private arenaService!: ArenaService
  private lairService!: LairService
  private clanLairService!: ClanLairService
  private raidService!: RaidService
  private inventoryService!: InventoryService
  private rarityShopService!: RarityShopService
  private taskService!: TaskService
  private smartUpgrade!: SmartUpgradeService
  private coliseumService!: ColiseumService
  private eventService!: EventService

  @inject()
  async prepare(
    accountService: AccountService,
    playwrightService: PlaywrightService,
    arenaService: ArenaService,
    lairService: LairService,
    clanLairService: ClanLairService,
    raidService: RaidService,
    inventoryService: InventoryService,
    rarityShopService: RarityShopService,
    taskService: TaskService,
    smartUpgrade: SmartUpgradeService,
    coliseumService: ColiseumService,
    eventService: EventService
  ) {
    this.accountService = accountService
    this.playwrightService = playwrightService
    this.arenaService = arenaService
    this.lairService = lairService
    this.clanLairService = clanLairService
    this.raidService = raidService
    this.inventoryService = inventoryService
    this.rarityShopService = rarityShopService
    this.taskService = taskService
    this.smartUpgrade = smartUpgrade
    this.coliseumService = coliseumService
    this.eventService = eventService

    const accountsList = await this.accountService.list()
    this.accounts = accountsList.map((acc) => ({
      username: acc.username,
      password: acc.password,
    }))

    this.logger.info(`Loaded ${this.accounts.length} account(s)`)
  }

  async run() {
    const threadCount = automationConfig.threads
    this.logger.info(`Running automation with ${threadCount} concurrent thread(s)`)

    // Shuffle accounts for randomized execution order
    const shuffledAccounts = [...this.accounts].sort(() => Math.random() - 0.5)

    const limiter = pLimit(threadCount)

    await Promise.all(
      shuffledAccounts.map((account) => limiter(() => this.runAccountAutomation(account)))
    )
  }

  async completed() {
    this.logger.info('All automation tasks completed')
  }

  private async runAccountAutomation(account: { username: string; password: string }) {
    try {
      const authCheck = (await ace.exec('auth:check', [
        '--username',
        account.username,
        '--password',
        account.password,
      ])) as AuthCheck

      if (!authCheck.isValidCredential()) {
        this.logger.error(`${account.username} has invalid credentials. Skipping.`)
        return
      }

      const context = await this.playwrightService.getContext('mrush.net', authCheck.username)

      this.logger.info(`Starting automation for ${authCheck.username}`)

      await this.executeAutomationTasks(context)

      this.logger.info(`Finished automation for ${authCheck.username}`)
    } catch (error) {
      this.logger.error(`Error running automation for ${account.username}: ${error}`)
    }
  }

  private async executeAutomationTasks(context: BrowserContext) {
    // Run event prepare hooks first (may modify per-user config)
    await this.eventService.prepareAll(context)

    await this.arenaService.run(context)
    await this.lairService.run(context)
    await this.clanLairService.run(context)
    await this.raidService.run(context)
    await this.inventoryService.run(context)

    const decisions = await this.rarityShopService.run(context)
    const boughtEquipment = decisions.filter((d) => d.shouldBuy && d.item.slot).length

    if (boughtEquipment > 0) {
      await this.inventoryService.run(context)
    }

    await this.smartUpgrade.runUntilComplete(context)
    await this.coliseumService.runUntilComplete(context)
    await this.taskService.run(context)
    await this.eventService.run(context)
  }
}
