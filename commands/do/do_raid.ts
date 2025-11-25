import { inject } from "@adonisjs/core"
import { BaseCommand } from "@adonisjs/core/ace"
import ace from "@adonisjs/core/services/ace"
import { CommandOptions } from "@adonisjs/core/types/ace"
import AuthCheck from "../auth/auth_check.js"
import { PlaywrightService } from "#services/playwright_service"
import RaidService from "#services/raid_service"

export default class DoRaid extends BaseCommand {
    static commandName = 'do:raid'
    static description = 'Do fights in the raid'

    static options: CommandOptions = {
        startApp: true
    }

    @inject()
    async run(raidService: RaidService, playwrightService: PlaywrightService) {
        const loginCommand = await ace.exec('auth:check', []) as AuthCheck;
        if (!loginCommand.isValidCredential()) {
            this.logger.error('Cannot proceed to raid without valid credentials.')
            return;
        }

        if (loginCommand.username) {
            const context = await playwrightService.getContext('mrush.net', loginCommand.username)
            await raidService.run(context)
        }
    }
}