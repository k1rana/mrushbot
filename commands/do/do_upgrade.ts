import SmartUpgradeService from "#services/smart_upgrade/smart_upgrade_service"
import { inject } from "@adonisjs/core"
import { BaseCommand } from "@adonisjs/core/ace"
import ace from "@adonisjs/core/services/ace"
import { CommandOptions } from "@adonisjs/core/types/ace"
import AuthCheck from "../auth/auth_check.js"
import PlaywrightService from "#services/playwright_service"

export default class DoUpgrade extends BaseCommand {

    static commandName = 'do:upgrade'
    static description = 'Perform smart upgrades for all upgradable stats'

    static options: CommandOptions = {
        startApp: true
    }

    @inject()
    async run(upgradeService: SmartUpgradeService, playwrightService: PlaywrightService) {
        const loginCommand = await ace.exec('auth:check', []) as AuthCheck;
        if (!loginCommand.isValidCredential()) {
            this.logger.error('Cannot proceed to upgrade without valid credentials.')
            return;
        }

        if (loginCommand.username) {
            const context = await playwrightService.getContext('mrush.net', loginCommand.username)
            await upgradeService.runUntilComplete(context)
        }
    }
}