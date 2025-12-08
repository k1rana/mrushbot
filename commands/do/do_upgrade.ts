import SmartUpgradeService from "#services/smart_upgrade/smart_upgrade_service"
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'

export default class DoUpgrade extends BaseDoCommand {
    static commandName = 'do:upgrade'
    static description = 'Perform smart upgrades for all upgradable stats'

    protected getRequiredServices() {
        return [SmartUpgradeService]
    }

    protected async executeAutomation(context: BrowserContext, upgradeService: SmartUpgradeService) {
        await upgradeService.runUntilComplete(context)
    }
}