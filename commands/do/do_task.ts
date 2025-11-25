import { inject } from "@adonisjs/core"
import { BaseCommand } from "@adonisjs/core/ace"
import ace from "@adonisjs/core/services/ace"
import { CommandOptions } from "@adonisjs/core/types/ace"
import AuthCheck from "../auth/auth_check.js"
import PlaywrightService from "#services/playwright_service"
import TaskService from "#services/task_service"

export default class DoTask extends BaseCommand {
    static commandName = 'do:task'
    static description = 'Claim all claimable story and daily task rewards'

    static options: CommandOptions = {
        startApp: true
    }

    @inject()
    async run(taskService: TaskService, playwrightService: PlaywrightService) {
        const loginCommand = await ace.exec('auth:check', []) as AuthCheck;
        if (!loginCommand.isValidCredential()) {
            this.logger.error('Cannot proceed to task without valid credentials.')
            return;
        }

        if (loginCommand.username) {
            const context = await playwrightService.getContext('mrush.net', loginCommand.username)
            await taskService.run(context)
        }
    }
}