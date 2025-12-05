import type { AtLeastOne } from './utils.js'

export type AvailabilityTaskFilter = AtLeastOne<{
  hasTitle: string
  maxProgress: number
}>
