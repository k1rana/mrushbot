import { inject } from '@adonisjs/core'
import { BaseCommand } from '@adonisjs/core/ace'
import ace from '@adonisjs/core/services/ace'
import { CommandOptions } from '@adonisjs/core/types/ace'
import AuthCheck from '../auth/auth_check.js'
import PlaywrightService from '#services/playwright_service'
import ColiseumService from '#services/coliseum_service'

export default class DoColiseum extends BaseCommand {
  static commandName = 'do:coliseum'
  static description = 'Do coliseum battle until no task available'

  static options: CommandOptions = {
    startApp: true,
  }

  @inject()
  async run(coliseumService: ColiseumService, playwrightService: PlaywrightService) {
    const loginCommand = (await ace.exec('auth:check', [])) as AuthCheck
    if (!loginCommand.isValidCredential()) {
      this.logger.error('Cannot proceed to coliseum without valid credentials.')
      return
    }

    if (loginCommand.username) {
      const context = await playwrightService.getContext('mrush.net', loginCommand.username)
      await coliseumService.runUntilComplete(context)
    }
  }
}
