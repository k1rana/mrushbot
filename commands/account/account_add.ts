import AccountService from '#services/account/account_service'
import { inject } from '@adonisjs/core'
import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class AccountAdd extends BaseCommand {
  static commandName = 'account:add'
  static description = 'Add a new account to the database'

  static options: CommandOptions = {
    startApp: true,
  }

  @inject()
  async run(accountService: AccountService) {
    const username = await this.prompt.ask('Enter username:')
    const password = await this.prompt.secure('Enter password:')
    try {
      const account = await accountService.add(username, password, true)
      this.logger.success(`Account added with ID: ${account.id}`)
    } catch (error) {
      this.logger.error(`Failed to add account: ${(error as Error).message}`)
    }
  }
}
