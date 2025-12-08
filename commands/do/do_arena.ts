import ArenaService from "#services/arena_service"
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'

export default class DoArena extends BaseDoCommand {
    static commandName = 'do:arena'
    static description = 'Do fights in the arena'

    protected getRequiredServices() {
        return [ArenaService]
    }

    protected async executeAutomation(context: BrowserContext, arenaService: ArenaService) {
        await arenaService.run(context)
    }
}