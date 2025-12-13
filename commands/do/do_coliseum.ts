import ColiseumService from '#services/battle/coliseum_service'
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'

export default class DoColiseum extends BaseDoCommand {
  static commandName = 'do:coliseum'
  static description = 'Do coliseum battle until no task available'

  protected getRequiredServices() {
    return [ColiseumService]
  }

  protected async executeAutomation(context: BrowserContext, coliseumService: ColiseumService) {
    await coliseumService.runUntilComplete(context)
  }
}
