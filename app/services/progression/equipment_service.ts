import { BrowserContext, Locator } from 'playwright'
import { userLogger } from '#services/utils/user_logger'
import { EquippedItem, EquipmentSlot } from '#types/equipment'

const VALID_SLOTS: EquipmentSlot[] = [
  'head',
  'shoulders',
  'chest',
  'gloves',
  'legs',
  'boots',
  'offhand',
  'mainhand',
  'ring',
  'seal',
]

export default class EquipmentService {
  async getEquippedItems(ctx: BrowserContext): Promise<EquippedItem[]> {
    const page = await ctx.newPage()

    try {
      await page.goto('https://mrush.net/gear')
      await page.waitForLoadState('networkidle')

      const items: EquippedItem[] = []
      const blocks = page.locator('div.bdr.cnr')
      const count = await blocks.count()

      for (let i = 0; i < count; i++) {
        const item = await this.parseBlock(blocks.nth(i))
        if (item) items.push(item)
      }

      userLogger.debug(page, `Parsed ${items.length} equipped items`)
      return items
    } finally {
      await page.close()
    }
  }

  private async parseBlock(block: Locator): Promise<EquippedItem | null> {
    const src = await block
      .locator('img.item_icon')
      .getAttribute('src')
      .catch(() => null)
    if (!src) return null

    const slotMatch = src.match(/\/(\d+)_(\w+)\.png$/)
    if (!slotMatch) return null

    const slot = this.toSlot(slotMatch[2])
    if (!slot) return null

    const text = await block
      .locator('span[class^="q"]')
      .innerText()
      .catch(() => '')
    const levelMatch = text.match(/\[(\d+)\/(\d+)\]/)
    if (!levelMatch) return null

    return {
      type: slot,
      level: Number.parseInt(levelMatch[1], 10),
      maxLevel: Number.parseInt(levelMatch[2], 10),
    }
  }

  private toSlot(str: string): EquipmentSlot | null {
    return VALID_SLOTS.includes(str as EquipmentSlot) ? (str as EquipmentSlot) : null
  }
}
