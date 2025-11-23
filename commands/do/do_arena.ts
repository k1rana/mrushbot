import ArenaService from "#services/arena_service"
import { inject } from "@adonisjs/core"
import { BaseCommand } from "@adonisjs/core/ace"
import ace from "@adonisjs/core/services/ace"
import { CommandOptions } from "@adonisjs/core/types/ace"
import AuthCheck from "../auth/auth_check.js"
import { PlaywrightService } from "#services/playwright_service"

export default class DoArena extends BaseCommand {

    static commandName = 'do:arena'
    static description = 'Do fights in the arena '

    static options: CommandOptions = {
        startApp: true
    }

    @inject()
    async run(arenaService: ArenaService, playwrightService: PlaywrightService) {
        const loginCommand = await ace.exec('auth:check', []) as AuthCheck;
        if (!loginCommand.isValidCredential()) {
            this.logger.error('Cannot proceed to arena without valid credentials.')
            return;
        }

        if (loginCommand.username) {
            const context = await playwrightService.getContext('mrush.net', loginCommand.username)
            await arenaService.run(context)
        }
    }
}