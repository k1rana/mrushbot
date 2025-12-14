import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Account from './account.js'
import { type ScheduledEventName, getEventNames } from '#types/scheduled_events'
import scheduledConfig from '#config/scheduled'

// Re-export for convenience
export type { ScheduledEventName }

export default class ScheduledEventAccount extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare accountId: string

  @column()
  declare eventName: ScheduledEventName

  @column()
  declare enabled: boolean

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => Account)
  declare account: BelongsTo<typeof Account>

  /**
   * Get all event names
   */
  static getEventNames(): ScheduledEventName[] {
    return getEventNames()
  }

  /**
   * Get human-readable event label from config
   */
  static getEventLabel(eventName: ScheduledEventName): string {
    return scheduledConfig.events[eventName]?.label ?? eventName
  }
}
