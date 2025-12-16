import TreasureIslandService from '#services/battle/treasure_island_service'
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'

export default class DoTreasureIsland extends BaseDoCommand {
  static commandName = 'do:treasure-island'
  static description = 'Participate in Treasure Island event'

  protected getRequiredServices() {
    return [TreasureIslandService]
  }

  protected async executeAutomation(
    context: BrowserContext,
    treasureIslandService: TreasureIslandService
  ) {
    await treasureIslandService.run(context)
  }
}
