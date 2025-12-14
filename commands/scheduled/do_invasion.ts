import InvasionService from '#services/battle/invasion_service'
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'

export default class DoInvasion extends BaseDoCommand {
  static commandName = 'do:invasion'
  static description = 'Run invasion battle automation (daily at 17:00 except Wednesday)'

  protected getRequiredServices() {
    return [InvasionService]
  }

  protected async executeAutomation(context: BrowserContext, invasionService: InvasionService) {
    await invasionService.run(context)
  }
}
