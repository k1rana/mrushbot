import { flags } from '@adonisjs/core/ace'
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'
import RarityShopService from '#services/progression/rarity_shop_service'

export default class DoRarityShop extends BaseDoCommand {
  static commandName = 'do:rarity-shop'
  static description = 'Auto-buy items from rarity shop'

  @flags.boolean({ description: 'Dry run: show what would be bought without buying', alias: 'd' })
  declare dryRun: boolean

  protected getRequiredServices() {
    return [RarityShopService]
  }

  protected async executeAutomation(context: BrowserContext, rarityShopService: RarityShopService) {
    const decisions = await rarityShopService.run(context, this.dryRun)

    if (this.dryRun) {
      this.logger.info('=== DRY RUN RESULTS ===')
    }

    const toBuy = decisions.filter((d) => d.shouldBuy)
    const toSkip = decisions.filter((d) => !d.shouldBuy)

    if (toBuy.length > 0) {
      this.logger.info(`\n${this.dryRun ? 'Would buy' : 'Bought'} (${toBuy.length} items):`)
      for (const d of toBuy) {
        this.logger.info(`  ✓ ${d.item.name} - ${d.item.price} silver - ${d.reason}`)
      }
    }

    if (toSkip.length > 0) {
      this.logger.info(`\nSkipped (${toSkip.length} items):`)
      for (const d of toSkip) {
        this.logger.info(`  ✗ ${d.item.name} - ${d.reason}`)
      }
    }

    this.logger.info(`\nTotal: ${toBuy.length} bought, ${toSkip.length} skipped`)
  }
}
