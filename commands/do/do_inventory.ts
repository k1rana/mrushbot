import InventoryService from "#services/inventory_service"
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'

export default class DoInventory extends BaseDoCommand {
    static commandName = 'do:inventory'
    static description = 'Equip all best items in inventory and dismantle useless ones'

    protected getRequiredServices() {
        return [InventoryService]
    }

    protected async executeAutomation(context: BrowserContext, inventoryService: InventoryService) {
        await inventoryService.run(context)
    }
}