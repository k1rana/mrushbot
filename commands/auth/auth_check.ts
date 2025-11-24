import AuthService from '#services/auth_service'
import { inject } from '@adonisjs/core'
import { args, BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class AuthCheck extends BaseCommand {

  static commandName = 'auth:check'
  static description = 'Check user credentials against mrush.net'

  static options: CommandOptions = {
    startApp: true
  }

  @flags.string({ description: 'Username for authentication', required: false })
  declare username: string

  @flags.string({ description: 'Pasword for authentication', required: false })
  declare password: string

  private isValid: boolean = false;

  @inject()
  async run(authService: AuthService) {

    if (!this.username) {
      this.username = await this.prompt.ask('Enter your username:')
    }

    if (!this.password) {
      this.password = await this.prompt.secure('Enter your password:')
    }

    if (!this.username || !this.password) {
      this.logger.error('Username and password are required.')
      return
    }

    const spinner = this.logger.await('Checking credentials');

    spinner.start();

    this.isValid = await authService.checkCredentials(this.username, this.password)

    spinner.stop()

    if (this.isValid) {
      this.logger.info('Credentials are valid.')
    } else {
      this.logger.error('Invalid credentials.')
    }
  }

  isValidCredential(): boolean {
    return this.isValid;
  }
}