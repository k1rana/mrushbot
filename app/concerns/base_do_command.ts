import { BaseCommand, flags } from '@adonisjs/core/ace'
import { CommandOptions } from '@adonisjs/core/types/ace'
import { BrowserContext } from 'playwright'
import PlaywrightService from '#services/playwright_service'
import AuthService from '#services/auth_service'
import Account from '#models/account'

export default abstract class BaseDoCommand extends BaseCommand {
  static options: CommandOptions = {
    startApp: true,
  }

  @flags.string({ description: 'Account ID from database' })
  declare accountId?: string

  @flags.string({ description: 'Username for manual authentication' })
  declare username?: string

  @flags.string({ description: 'Password for manual authentication' })
  declare password?: string

  /**
   * The main automation logic that child classes must implement
   */
  protected abstract executeAutomation(
    context: BrowserContext,
    ...services: any[]
  ): Promise<void>

  /**
   * Get the list of services to inject for this command
   * Child classes should override this to specify their dependencies
   */
  protected getRequiredServices(): any[] {
    return []
  }

  /**
   * Main run method that handles authentication and context setup
   */
  async run() {
    const playwrightService = await this.app.container.make(PlaywrightService)
    const authService = await this.app.container.make(AuthService)

    // Get credentials from account ID or manual input
    const credentials = await this.resolveCredentials(authService)

    if (!credentials) {
      this.logger.error('Failed to resolve credentials.')
      return
    }

    // Validate credentials
    const isValid = await this.validateCredentials(authService, credentials)

    if (!isValid) {
      this.logger.error('Cannot proceed without valid credentials.')
      return
    }

    // Get browser context
    const context = await playwrightService.getContext('mrush.net', credentials.username)

    // Get required services
    const services = await this.resolveServices()

    // Execute the automation logic
    await this.executeAutomation(context, ...services)
  }

  /**
   * Resolve credentials from account ID or manual input
   */
  private async resolveCredentials(
    _authService: AuthService
  ): Promise<{ username: string; password: string } | null> {
    // Priority 1: Account ID from database (via flag)
    if (this.accountId) {
      const account = await Account.find(this.accountId)
      if (!account) {
        this.logger.error(`Account with ID ${this.accountId} not found.`)
        return null
      }
      return {
        username: account.username,
        password: account.password,
      }
    }

    // Priority 2: Manual username/password from flags
    if (this.username && this.password) {
      return {
        username: this.username,
        password: this.password,
      }
    }

    // Priority 3: Interactive - choose from accounts or type manually
    let page = 1
    const limit = 5

    while (true) {
      const accounts = await Account.query()
        .whereNull('deleted_at')
        .orderBy('created_at', 'desc')
        .paginate(page, limit)

      if (accounts.isEmpty && page === 1) {
        // No saved accounts, prompt for credentials
        const username = await this.prompt.ask('Enter your username:')
        const password = await this.prompt.secure('Enter your password:')

        if (!username || !password) {
          this.logger.error('Username and password are required.')
          return null
        }

        return { username, password }
      }

      const choices = accounts.map((account) => ({
        name: account.id,
        message: account.username,
        hint: 'Use saved account',
      }))

      if (accounts.currentPage < accounts.lastPage) {
        choices.push({
          name: 'next',
          message: 'Next Page >>',
          hint: 'Show more accounts',
        })
      }

      if (accounts.currentPage > 1) {
        choices.push({
          name: 'prev',
          message: '<< Previous Page',
          hint: 'Show previous accounts',
        })
      }

      choices.push({
        name: 'manual',
        message: '🖊️  Type credentials manually',
        hint: 'Enter username and password',
      })

      const choice = await this.prompt.choice(
        `Select an account (Page ${accounts.currentPage}/${accounts.lastPage})`,
        choices
      )

      // Debug choice
      // console.log('DEBUG: Choice is', choice)

      if (choice === 'next') {
        page++
        continue
      }

      if (choice === 'prev') {
        page--
        continue
      }

      if (choice === 'manual') {
        const username = await this.prompt.ask('Enter your username:')
        const password = await this.prompt.secure('Enter your password:')

        if (!username || !password) {
          this.logger.error('Username and password are required.')
          return null
        }

        return { username, password }
      }

      // Find account by ID
      const account = await Account.find(choice)
      if (!account) {
        this.logger.error('Account not found.')
        return null
      }
      return {
        username: account.username,
        password: account.password,
      }
    }
  }  /**
   * Validate credentials against the authentication service
   */
  private async validateCredentials(
    authService: AuthService,
    credentials: { username: string; password: string }
  ): Promise<boolean> {
    const spinner = this.logger.await('Checking credentials')
    spinner.start()

    const isValid = await authService.checkCredentials(credentials.username, credentials.password)

    spinner.stop()

    if (isValid) {
      this.logger.info('Credentials are valid.')
    } else {
      this.logger.error('Invalid credentials.')
    }

    return isValid
  }

  /**
   * Resolve and instantiate required services for the command
   */
  private async resolveServices(): Promise<any[]> {
    const serviceClasses = this.getRequiredServices()
    const services: any[] = []

    for (const ServiceClass of serviceClasses) {
      const service = await this.app.container.make(ServiceClass)
      services.push(service)
    }

    return services
  }
}
