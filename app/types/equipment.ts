/**
 * Equipment slot types
 */
export type EquipmentSlot =
  | 'head'
  | 'shoulders'
  | 'chest'
  | 'gloves'
  | 'legs'
  | 'boots'
  | 'offhand'
  | 'mainhand'
  | 'ring'
  | 'seal'

/**
 * Minimal equipment info for rarity shop
 */
export interface EquippedItem {
  /** Equipment slot type parsed from image (e.g., "12_head.png" -> "head") */
  type: EquipmentSlot

  /** Current rarity level (first number in [level/maxLevel]) */
  level: number

  /** Max rarity level - higher = better quality tier */
  maxLevel: number
}
