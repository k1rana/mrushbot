import { inject } from "@adonisjs/core"
import { BaseCommand } from "@adonisjs/core/ace"
import ace from "@adonisjs/core/services/ace"
import { CommandOptions } from "@adonisjs/core/types/ace"
import AuthCheck from "../auth/auth_check.js"
import { PlaywrightService } from "#services/playwright_service"
import InventoryService from "#services/inventory_service"

export default class DoInventory extends BaseCommand {
    static commandName = 'do:inventory'
    static description = 'Equip all best items in inventory and dismantle useless ones'

    static options: CommandOptions = {
        startApp: true
    }

    @inject()
    async run(inventoryService: InventoryService, playwrightService: PlaywrightService) {
        const loginCommand = await ace.exec('auth:check', []) as AuthCheck;
        if (!loginCommand.isValidCredential()) {
            this.logger.error('Cannot proceed to inventory filtering without valid credentials.')
            return;
        }

        if (loginCommand.username) {
            const context = await playwrightService.getContext('mrush.net', loginCommand.username)
            await inventoryService.run(context)
        }
    }
}