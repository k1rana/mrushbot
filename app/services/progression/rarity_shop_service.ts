import { BrowserContext, Locator, Page } from 'playwright'
import { userLogger } from '#services/utils/user_logger'
import EquipmentService from '#services/progression/equipment_service'
import ExtractorService from '#services/utils/extractor_service'
import { EquippedItem, EquipmentSlot } from '#types/equipment'
import { inject } from '@adonisjs/core'

interface ShopItem {
  id: string
  name: string
  detailUrl: string
  imageUrl: string
  price: number
  currency: 'gold' | 'silver'
  slot?: EquipmentSlot // only for equipment items
}

interface BuyDecision {
  item: ShopItem
  reason: string
  shouldBuy: boolean
  shopLevel?: number
  shopMaxLevel?: number
}

// Auto-buy patterns (no detail check needed)
const AUTO_BUY_PATTERNS = [
  /ore/i,
  /buff/i,
  /health\d*/i,
  /attack\d*/i,
  /armor\d*/i,
  /book\d*/i,
  /mazeKey/i,
  /premium/i,
]

// Equipment pattern: {id}_{slot}.png
const EQUIPMENT_PATTERN = /\/(\d+)_(\w+)\.png$/

const VALID_SLOTS: EquipmentSlot[] = [
  'head',
  'shoulders',
  'chest',
  'gloves',
  'legs',
  'boots',
  'offhand',
  'mainhand',
]

const BUDGET_THRESHOLD = 0.27 // 27% of silver

@inject()
export default class RarityShopService {
  constructor(
    private equipmentService: EquipmentService,
    private extractorService: ExtractorService
  ) {}

  /**
   * Run rarity shop automation
   * @param dryRun - if true, only return decisions without buying
   */
  async run(ctx: BrowserContext, dryRun = false): Promise<BuyDecision[]> {
    const page = await ctx.newPage()
    const allDecisions: BuyDecision[] = []

    try {
      // Get equipped items first
      const equipped = await this.equipmentService.getEquippedItems(ctx)
      const equippedMap = new Map(equipped.map((e) => [e.type, e]))

      // Go to rarity shop
      await page.goto('https://mrush.net/rarityShop')
      await page.waitForLoadState('domcontentloaded')

      // Wait for shop items to be visible
      await page
        .locator('div.inbl.rs_lot')
        .first()
        .waitFor({ state: 'visible', timeout: 10000 })
        .catch(() => {
          userLogger.debug(page, 'No shop items visible after 10s')
        })

      // Get current silver
      const silver = await this.extractorService.getSilver(page)
      const budget = silver * BUDGET_THRESHOLD

      userLogger.info(
        page,
        `Silver: ${silver}, Budget (${BUDGET_THRESHOLD * 100}%): ${Math.floor(budget)}`
      )

      // Parse shop items
      userLogger.debug(page, 'Parsing shop items...')
      const items = await this.parseShopItems(page)
      userLogger.debug(page, `Found ${items.length} items in shop`)

      // Evaluate all items first
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        userLogger.debug(
          page,
          `[${i + 1}/${items.length}] Evaluating: ${item.name} (${item.slot || 'non-equipment'})`
        )
        const decision = await this.evaluateItem(page, item, equippedMap, budget)
        allDecisions.push(decision)
      }

      // Filter unique slots - pick best per slot (maxLevel first, then level)
      const finalDecisions = this.filterUniqueSlots(allDecisions)

      // Buy filtered items
      for (const decision of finalDecisions) {
        if (decision.shouldBuy && !dryRun) {
          await this.buyItem(page, decision.item)
        }
      }

      return finalDecisions
    } finally {
      await page.close()
    }
  }

  /**
   * Filter unique slots - if multiple equipment items for same slot,
   * pick best one (maxLevel first, then level)
   */
  private filterUniqueSlots(decisions: BuyDecision[]): BuyDecision[] {
    const equipmentToBuy = decisions.filter((d) => d.shouldBuy && d.item.slot)
    const nonEquipment = decisions.filter((d) => !d.item.slot)
    const skipped = decisions.filter((d) => !d.shouldBuy)

    // Group by slot
    const slotMap = new Map<EquipmentSlot, BuyDecision[]>()
    for (const d of equipmentToBuy) {
      const slot = d.item.slot!
      if (!slotMap.has(slot)) slotMap.set(slot, [])
      slotMap.get(slot)!.push(d)
    }

    // Pick best per slot
    const bestPerSlot: BuyDecision[] = []
    for (const [slot, items] of slotMap) {
      if (items.length === 1) {
        bestPerSlot.push(items[0])
      } else {
        // Sort by maxLevel desc, then level desc
        items.sort((a, b) => {
          const maxLevelDiff = (b.shopMaxLevel ?? 0) - (a.shopMaxLevel ?? 0)
          if (maxLevelDiff !== 0) return maxLevelDiff
          return (b.shopLevel ?? 0) - (a.shopLevel ?? 0)
        })
        bestPerSlot.push(items[0])
        // Mark others as skipped
        for (let i = 1; i < items.length; i++) {
          items[i].shouldBuy = false
          items[i].reason = `Duplicate slot (better ${slot} available)`
          skipped.push(items[i])
        }
      }
    }

    return [...bestPerSlot, ...nonEquipment, ...skipped]
  }

  private async parseShopItems(page: Page): Promise<ShopItem[]> {
    const items: ShopItem[] = []
    const lots = page.locator('div.inbl.rs_lot')
    const count = await lots.count()

    for (let i = 0; i < count; i++) {
      const item = await this.parseLot(lots.nth(i))
      if (item) items.push(item)
    }

    return items
  }

  private async parseLot(lot: Locator): Promise<ShopItem | null> {
    const TIMEOUT = 5000 // 5 seconds max

    try {
      // Check if already purchased - skip these
      const purchasedText = await lot.locator('text=Purchased').count()
      if (purchasedText > 0) {
        return null // Already purchased, skip
      }

      // Get detail link and name
      const link = lot.locator('a.white[href*="rarityShop/desc"]')
      const href = await link.getAttribute('href', { timeout: TIMEOUT })
      const name = await link.innerText({ timeout: TIMEOUT })
      if (!href || !name) return null

      // Get image
      const img = lot.locator('div.cntr.mb5 img')
      const imageUrl = await img.getAttribute('src', { timeout: TIMEOUT })
      if (!imageUrl) return null

      // Get price button
      const priceBtn = lot.locator('a.ubtn[href*="rarityShop/desc"]')
      const priceBtnCount = await priceBtn.count()
      if (priceBtnCount === 0) return null // No buy button, skip

      const priceHtml = await priceBtn.innerHTML({ timeout: TIMEOUT })

      // Parse currency
      const currency = priceHtml.includes('gold.png') ? 'gold' : 'silver'

      // Parse price
      const priceMatch = priceHtml.match(/>(\d+[.,]?\d*[km]?)</i)
      const price = priceMatch ? this.extractorService.parseNumber(priceMatch[1]) : 0

      // Extract ID from href
      const idMatch = href.match(/id=(\d+)/)
      const id = idMatch ? idMatch[1] : ''

      // Check if equipment
      const slotMatch = imageUrl.match(EQUIPMENT_PATTERN)
      const slot =
        slotMatch && VALID_SLOTS.includes(slotMatch[2] as EquipmentSlot)
          ? (slotMatch[2] as EquipmentSlot)
          : undefined

      return { id, name, detailUrl: href, imageUrl, price, currency, slot }
    } catch (error) {
      userLogger.debug(lot.page(), `Failed to parse lot: ${error.message}`)
      return null
    }
  }

  private async evaluateItem(
    page: Page,
    item: ShopItem,
    equipped: Map<EquipmentSlot, EquippedItem>,
    budget: number
  ): Promise<BuyDecision> {
    // Rule 1: Only silver
    if (item.currency !== 'silver') {
      return { item, shouldBuy: false, reason: 'Not silver' }
    }

    // Rule 2: Check budget
    if (item.price > budget) {
      return {
        item,
        shouldBuy: false,
        reason: `Over budget (${item.price} > ${Math.floor(budget)})`,
      }
    }

    // Rule 3: Auto-buy items
    if (this.isAutoBuyItem(item.imageUrl)) {
      return { item, shouldBuy: true, reason: 'Auto-buy item' }
    }

    // Rule 4: Equipment - need detail check
    if (item.slot) {
      return await this.evaluateEquipment(page, item, equipped)
    }

    return { item, shouldBuy: false, reason: 'Unknown item type' }
  }

  private isAutoBuyItem(imageUrl: string): boolean {
    return AUTO_BUY_PATTERNS.some((pattern) => pattern.test(imageUrl))
  }

  private async evaluateEquipment(
    page: Page,
    item: ShopItem,
    equipped: Map<EquipmentSlot, EquippedItem>
  ): Promise<BuyDecision> {
    try {
      // Go to detail page
      userLogger.debug(page, `Navigating to detail: ${item.detailUrl}`)
      await page.goto(`https://mrush.net${item.detailUrl}`, { timeout: 15000 })
      await page.waitForLoadState('domcontentloaded', { timeout: 10000 })
      userLogger.debug(page, 'Detail page loaded')

      // Parse level/maxLevel from detail
      const raritySpan = page.locator('span[class^="q"]')
      const text = await raritySpan.innerText().catch(() => '')
      const match = text.match(/\[(\d+)\/(\d+)\]/)

      if (!match) {
        await page.goto('https://mrush.net/rarityShop')
        await page.waitForLoadState('domcontentloaded')
        return { item, shouldBuy: false, reason: 'Cannot parse level info' }
      }

      const shopLevel = Number.parseInt(match[1], 10)
      const shopMaxLevel = Number.parseInt(match[2], 10)

      // Get equipped item for this slot
      const equippedItem = equipped.get(item.slot!)

      // Back to shop
      await page.goto('https://mrush.net/rarityShop')
      await page.waitForLoadState('domcontentloaded')

      if (!equippedItem) {
        return {
          item,
          shouldBuy: true,
          reason: `No equipped item in ${item.slot}`,
          shopLevel,
          shopMaxLevel,
        }
      }

      // Check if shop maxLevel >= equipped maxLevel
      if (shopMaxLevel < equippedItem.maxLevel) {
        return {
          item,
          shouldBuy: false,
          reason: `Lower tier (${shopMaxLevel} < ${equippedItem.maxLevel})`,
          shopLevel,
          shopMaxLevel,
        }
      }

      // Skip rule: if SHOP maxLevel <= 20 and SHOP level is near max (possibly accumulation of useless items)
      // Threshold: 2 for maxLevel<=10, 1 for maxLevel=20
      if (shopMaxLevel <= 20) {
        const threshold = shopMaxLevel <= 10 ? 2 : 1
        if (shopLevel > shopMaxLevel - threshold) {
          return {
            item,
            shouldBuy: false,
            reason: `Shop item near max (${shopLevel}/${shopMaxLevel}), possibly accumulation of useless items`,
            shopLevel,
            shopMaxLevel,
          }
        }
      }

      return {
        item,
        shouldBuy: true,
        reason: `Better tier (shop: ${shopLevel}/${shopMaxLevel}, equipped: ${equippedItem.level}/${equippedItem.maxLevel})`,
        shopLevel,
        shopMaxLevel,
      }
    } catch (error) {
      userLogger.debug(page, `Failed to evaluate equipment ${item.name}: ${error.message}`)
      // Try to go back to shop
      await page.goto('https://mrush.net/rarityShop').catch(() => {})
      await page.waitForLoadState('domcontentloaded').catch(() => {})
      return { item, shouldBuy: false, reason: `Navigation error: ${error.message}` }
    }
  }

  private async buyItem(page: Page, item: ShopItem): Promise<void> {
    // Go to detail page
    await page.goto(`https://mrush.net${item.detailUrl}`)
    await page.waitForLoadState('domcontentloaded')

    // Click buy button
    const buyBtn = page.locator('a.ubtn.green[href*="rarityShop/buy"]')
    if (await buyBtn.isVisible()) {
      userLogger.info(page, `Buying: ${item.name} for ${item.price} silver`)
      await buyBtn.click()
      await page.waitForLoadState('domcontentloaded')
    }

    // Back to shop
    await page.goto('https://mrush.net/rarityShop')
    await page.waitForLoadState('domcontentloaded')
  }
}
