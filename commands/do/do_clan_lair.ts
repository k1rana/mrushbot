import ClanLairService from '#services/battle/clan_lair_service'
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'

export default class DoClanLair extends BaseDoCommand {
  static commandName = 'do:clan_lair'
  static description = 'Do fights in the clan dragon lair'

  protected getRequiredServices() {
    return [ClanLairService]
  }

  protected async executeAutomation(context: BrowserContext, clanLairService: ClanLairService) {
    await clanLairService.run(context)
  }
}
