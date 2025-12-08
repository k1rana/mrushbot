import RaidService from "#services/raid_service"
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'

export default class DoRaid extends BaseDoCommand {
    static commandName = 'do:raid'
    static description = 'Do fights in the raid'

    protected getRequiredServices() {
        return [RaidService]
    }

    protected async executeAutomation(context: BrowserContext, raidService: RaidService) {
        await raidService.run(context)
    }
}