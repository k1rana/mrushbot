import LairService from "#services/lair_service"
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'

export default class DoLair extends BaseDoCommand {
    static commandName = 'do:lair'
    static description = 'Do fights in the lair'

    protected getRequiredServices() {
        return [LairService]
    }

    protected async executeAutomation(context: BrowserContext, lairService: LairService) {
        await lairService.run(context)
    }
}