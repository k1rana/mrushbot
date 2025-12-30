import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import Account from '#models/account'

export default class AccountList extends BaseCommand {
  static commandName = 'account:list'
  static description = 'List all accounts in the database'

  static options: CommandOptions = {
    startApp: true,
  }

  @flags.boolean({ description: 'Show inactive accounts', default: false })
  declare showInactive: boolean

  @flags.boolean({ description: 'Show only inactive accounts', default: false })
  declare onlyInactive: boolean

  @flags.boolean({ description: 'Show only active accounts', default: false })
  declare active: boolean

  @flags.boolean({ description: 'Show only inactive accounts (alias)', default: false })
  declare inactive: boolean

  @flags.boolean({ description: 'Interactive mode to toggle account status', default: false })
  declare interactive: boolean

  @flags.number({ description: 'Limit the number of results', default: 50 })
  declare limit: number

  @flags.number({ description: 'Page number', default: 1 })
  declare page: number

  async run() {
    try {
      const page = this.page
      const perPage = this.limit

      let query = Account.query().orderBy('created_at', 'desc')

      if (this.onlyInactive || this.inactive) {
        query = query.where('is_active', false)
      } else if (this.active) {
        query = query.where('is_active', true)
      } else if (!this.showInactive && !this.interactive) {
        // If not interactive and no specific filter, maybe show all?
        // The proxy list defaults to active only unless showInactive is passed.
        // But user said "account:list aja biar bisa toggle".
        // If interactive, we probably want to see everything or handle pagination.
        // Let's stick to standard logic: show active by default unless told otherwise,
        // or maybe for accounts specifically show all?
        // Let's follow proxy list logic:
        // Proxy list: if onlyInactive -> inactive. if !showInactive -> active.
        query = query.where('is_active', true)
      }

      const accounts = await query.paginate(page, perPage)
      const allAccounts = accounts.all()

      if (allAccounts.length === 0) {
        this.logger.info('No accounts found')
        return
      }

      if (this.interactive) {
        // Interactive mode - show selection to activate/deactivate
        // Note: Pagination applies to what we see to toggle.

        const action = await this.prompt.choice(
          'What would you like to do?',
          ['activate', 'deactivate', 'view_only'],
          { default: 'view_only' }
        )

        if (action === 'view_only') {
          this.displayAccounts(allAccounts)
          return
        }

        const selectedIds = await this.prompt.multiple(
          `Select accounts to ${action}`,
          allAccounts.map((account) => ({
            name: account.id.toString(),
            hint: `${this.getStatusBadge(account)} ${account.username}`,
          }))
        )

        if (selectedIds.length < 1) {
          this.logger.error('No account was selected')
          return
        }

        const spinner = this.logger.await(
          `${action === 'activate' ? 'Activating' : 'Deactivating'} selected accounts`
        )
        spinner.start()

        await Account.query()
          .whereIn(
            'id',
            selectedIds.map((id) => id)
          )
          .update({ is_active: action === 'activate' })

        spinner.stop()

        this.logger.success(
          `Successfully ${action === 'activate' ? 'activated' : 'deactivated'} ${selectedIds.length} account(s)`
        )
      } else {
        // View only mode
        this.displayAccounts(allAccounts)

        // Show pagination info if needed
        if (accounts.lastPage > 1) {
          this.logger.info(
            `\nPage ${accounts.currentPage} of ${accounts.lastPage} (Total: ${accounts.total})`
          )
        }
      }
    } catch (error) {
      this.logger.error(`Failed to list accounts: ${error.message}`)
    }
  }

  private displayAccounts(accounts: Account[]) {
    this.logger.info(`Found ${accounts.length} account(s):\n`)

    accounts.forEach((account) => {
      const status = this.getStatusBadge(account)
      this.logger.info(`[${account.id}] ${account.username} - ${status}`)
    })
  }

  private getStatusBadge(account: Account): string {
    return account.isActive ? this.colors.green('Active') : this.colors.red('Inactive')
  }
}
