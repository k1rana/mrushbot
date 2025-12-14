import ScheduledEventAccount, { type ScheduledEventName } from '#models/scheduled_event_account'
import Account from '#models/account'
import scheduledConfig from '#config/scheduled'

export default class ScheduledEventService {
  /**
   * Check if an event is enabled for an account
   * Uses config default if no override record exists
   */
  async isEventEnabled(accountId: string, eventName: ScheduledEventName): Promise<boolean> {
    const override = await ScheduledEventAccount.query()
      .where('account_id', accountId)
      .where('event_name', eventName)
      .first()

    if (override) {
      return override.enabled
    }

    // Use config default
    return scheduledConfig.events[eventName]?.defaultEnabled ?? true
  }

  /**
   * Get all accounts that have an event enabled
   */
  async getEnabledAccounts(eventName: ScheduledEventName): Promise<Account[]> {
    const defaultEnabled = scheduledConfig.events[eventName]?.defaultEnabled ?? true

    // Get all active accounts
    const allAccounts = await Account.query().whereNull('deleted_at')

    // Get overrides for this event
    const overrides = await ScheduledEventAccount.query().where('event_name', eventName)

    const overrideMap = new Map(overrides.map((o) => [o.accountId, o.enabled]))

    // Filter accounts based on overrides or default
    return allAccounts.filter((account) => {
      const override = overrideMap.get(account.id)
      return override !== undefined ? override : defaultEnabled
    })
  }

  /**
   * Toggle event status for an account
   */
  async toggleEvent(
    accountId: string,
    eventName: ScheduledEventName
  ): Promise<{ enabled: boolean; wasOverride: boolean }> {
    const existing = await ScheduledEventAccount.query()
      .where('account_id', accountId)
      .where('event_name', eventName)
      .first()

    if (existing) {
      existing.enabled = !existing.enabled
      await existing.save()
      return { enabled: existing.enabled, wasOverride: true }
    }

    // Create override with opposite of default
    const defaultEnabled = scheduledConfig.events[eventName]?.defaultEnabled ?? true
    const newRecord = await ScheduledEventAccount.create({
      accountId,
      eventName,
      enabled: !defaultEnabled,
    })

    return { enabled: newRecord.enabled, wasOverride: false }
  }

  /**
   * Set event status for an account
   */
  async setEventStatus(
    accountId: string,
    eventName: ScheduledEventName,
    enabled: boolean
  ): Promise<void> {
    await ScheduledEventAccount.updateOrCreate({ accountId, eventName }, { enabled })
  }

  /**
   * Set event status for all accounts
   */
  async setEventStatusForAll(eventName: ScheduledEventName, enabled: boolean): Promise<number> {
    const accounts = await Account.query().whereNull('deleted_at')

    for (const account of accounts) {
      await this.setEventStatus(account.id, eventName, enabled)
    }

    return accounts.length
  }

  /**
   * Get status overview for all accounts and events
   */
  async getStatusOverview(): Promise<
    Array<{
      account: Account
      events: Record<ScheduledEventName, { enabled: boolean; isOverride: boolean }>
    }>
  > {
    const accounts = await Account.query().whereNull('deleted_at')
    const allOverrides = await ScheduledEventAccount.query()

    const overridesByAccount = new Map<string, Map<ScheduledEventName, boolean>>()
    for (const override of allOverrides) {
      if (!overridesByAccount.has(override.accountId)) {
        overridesByAccount.set(override.accountId, new Map())
      }
      overridesByAccount.get(override.accountId)!.set(override.eventName, override.enabled)
    }

    return accounts.map((account) => {
      const accountOverrides = overridesByAccount.get(account.id) || new Map()
      const events = {} as Record<ScheduledEventName, { enabled: boolean; isOverride: boolean }>

      for (const eventName of ScheduledEventAccount.getEventNames()) {
        const override = accountOverrides.get(eventName)
        if (override !== undefined) {
          events[eventName] = { enabled: override, isOverride: true }
        } else {
          events[eventName] = {
            enabled: scheduledConfig.events[eventName]?.defaultEnabled ?? true,
            isOverride: false,
          }
        }
      }

      return { account, events }
    })
  }

  /**
   * Remove all overrides for an event (reset to config defaults)
   */
  async resetEventToDefault(eventName: ScheduledEventName): Promise<number> {
    const deleted = await ScheduledEventAccount.query().where('event_name', eventName).delete()

    return deleted[0] ?? 0
  }
}
