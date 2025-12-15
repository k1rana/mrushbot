import TohService from '#services/battle/toh_service'
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'

export default class DoToh extends BaseDoCommand {
  static commandName = 'do:toh'
  static description = 'Run Tournament of Heroes automation'

  protected getRequiredServices() {
    return [TohService]
  }

  protected async executeAutomation(context: BrowserContext, tohService: TohService) {
    await tohService.run(context)
  }
}
