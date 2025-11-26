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

export default class AutomationRun extends BaseCommand {
  static commandName = 'automation:run'
  static description = 'Run the automation'

  static options: CommandOptions = {
    startApp: true
  }

  @inject()
  async run(
    accountService: AccountService,
    playwrightService: PlaywrightService,
    arenaService: ArenaService,
    lairService: LairService,
    raidService: RaidService,
    inventoryService: InventoryService,
    taskService: TaskService,
    smartUpgrade: SmartUpgradeService
  ) {
    const accounts = (await accountService.list()).map((acc) => ({
      username: acc.username,
      password: acc.password
    }))

    for (const account of accounts) {

      const authCheck = await ace.exec('auth:check', [
        '--username',
        account.username,
        '--password',
        account.password
      ]) as AuthCheck

      if (!authCheck.isValidCredential()) {
        this.logger.error(`${account.username} has invalid credentials. Skipping.`)
        continue;
      }
      const context = await playwrightService.getContext('mrush.net', authCheck.username)

      this.logger.info(`Starting automation for ${authCheck.username}`)
      await arenaService.run(context);
      await lairService.run(context);
      await raidService.run(context);
      await inventoryService.run(context);
      await taskService.run(context);
      await smartUpgrade.runUntilComplete(context);

      this.logger.info(`Finished automation for ${authCheck.username}`)
    }
  }
}