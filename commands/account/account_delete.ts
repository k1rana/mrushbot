import AccountService from '#services/account_service'
import { inject } from '@adonisjs/core'
import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class AccountDelete extends BaseCommand {
  static commandName = 'account:delete'
  static description = 'Delete one or multiple account based on database'

  static options: CommandOptions = {
    startApp: true
  }

  @inject()
  async run(
    accountService: AccountService
  ) {
    const accounts = await accountService.list();

    const selectedIds = await this.prompt.multiple(
      "Please select one or more account to delete",
      accounts.map((value) => ({
        name: value.id,
        hint: value.username
      }))
    )

    if (selectedIds.length < 1) {
      this.logger.error('No account(s) was selected')
      return;
    }

    const spinner = this.logger.await('Deleting selected accounts');
    spinner.start();
    await accountService.delete(selectedIds);
    spinner.stop();

    this.logger.info('Selected accounts deleted successfully');
  }
}