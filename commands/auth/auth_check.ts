import AuthService from '#services/auth_service'
import { inject } from '@adonisjs/core'
import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class AuthCheck extends BaseCommand {

  static commandName = 'auth:check'
  static description = 'Check user credentials against mrush.net'

  static options: CommandOptions = {
    startApp: true
  }

  @inject()
  async run(authService: AuthService) {

    const username = await this.prompt.ask('Enter your username:')
    const password = await this.prompt.secure('Enter your password:')

    if (!username || !password) {
      this.logger.error('Username and password are required.')
      return
    }

    const spinner = this.logger.await('Checking credentials...');

    spinner.start()

    const isValid = await authService.checkCredentials(username, password)

    spinner.stop()

    if (isValid) {
      this.logger.info('Credentials are valid.')
    } else {
      this.logger.error('Invalid credentials.')
    }
  }
}