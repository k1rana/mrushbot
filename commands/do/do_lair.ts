import { inject } from "@adonisjs/core"
import { BaseCommand } from "@adonisjs/core/ace"
import ace from "@adonisjs/core/services/ace"
import { CommandOptions } from "@adonisjs/core/types/ace"
import AuthCheck from "../auth/auth_check.js"
import { PlaywrightService } from "#services/playwright_service"
import LairService from "#services/lair_service"

export default class DoLair extends BaseCommand {
    static commandName = 'do:lair'
    static description = 'Do fights in the lair'

    static options: CommandOptions = {
        startApp: true
    }

    @inject()
    async run(lairService: LairService, playwrightService: PlaywrightService) {
        const loginCommand = await ace.exec('auth:check', []) as AuthCheck;
        if (!loginCommand.isValidCredential()) {
            this.logger.error('Cannot proceed to lair without valid credentials.')
            return;
        }

        if (loginCommand.username) {
            const context = await playwrightService.getContext('mrush.net', loginCommand.username)
            await lairService.run(context)
        }
    }
}