import { inject } from '@adonisjs/core'
import { BaseCommand } from '@adonisjs/core/ace'
import ace from '@adonisjs/core/services/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import AuthCheck from '../auth/auth_check.js'
import PlaywrightService from '#services/playwright_service'

import AccountService from '#services/account_service'
import ArenaService from '#services/arena_service'
import LairService from '#services/lair_service'
import RaidService from '#services/raid_service'
import InventoryService from '#services/inventory_service'
import TaskService from '#services/task_service'
import SmartUpgradeService from '#services/smart_upgrade/smart_upgrade_service'
import automationConfig from '#config/automation'
import { BrowserContext } from 'playwright'
import ColiseumService from '#services/coliseum_service'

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
  private raidService!: RaidService
  private inventoryService!: InventoryService
  private taskService!: TaskService
  private smartUpgrade!: SmartUpgradeService
  private coliseumService!: ColiseumService

  @inject()
  async prepare(
    accountService: AccountService,
    playwrightService: PlaywrightService,
    arenaService: ArenaService,
    lairService: LairService,
    raidService: RaidService,
    inventoryService: InventoryService,
    taskService: TaskService,
    smartUpgrade: SmartUpgradeService,
    coliseumService: ColiseumService
  ) {
    this.accountService = accountService
    this.playwrightService = playwrightService
    this.arenaService = arenaService
    this.lairService = lairService
    this.raidService = raidService
    this.inventoryService = inventoryService
    this.taskService = taskService
    this.smartUpgrade = smartUpgrade
    this.coliseumService = coliseumService

    this.accounts = (await this.accountService.list()).map((acc) => ({
      username: acc.username,
      password: acc.password,
    }))

    this.logger.info(`Loaded ${this.accounts.length} account(s)`)
  }

  async run() {
    const threadCount = automationConfig.threads
    this.logger.info(`Running automation with ${threadCount} concurrent thread(s)`)

    // Process accounts in batches based on thread count
    for (let i = 0; i < this.accounts.length; i += threadCount) {
      const batch = this.accounts.slice(i, i + threadCount)
      await Promise.all(batch.map((account) => this.runAccountAutomation(account)))
    }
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
    await this.arenaService.run(context)
    await this.lairService.run(context)
    await this.raidService.run(context)
    await this.inventoryService.run(context)
    await this.smartUpgrade.runUntilComplete(context)
    await this.coliseumService.runUntilComplete(context)
    await this.taskService.run(context)
  }
}
