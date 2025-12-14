import { BaseCommand, args, flags } from '@adonisjs/core/ace'
import { CommandOptions } from '@adonisjs/core/types/ace'
import { inject } from '@adonisjs/core'
import ScheduledEventService from '#services/core/scheduled_event_service'
import ScheduledEventAccount, { type ScheduledEventName } from '#models/scheduled_event_account'
import Account from '#models/account'

export default class ScheduledToggle extends BaseCommand {
  static commandName = 'scheduled:toggle'
  static description = 'Toggle scheduled event status for accounts'

  static options: CommandOptions = {
    startApp: true,
  }

  @args.string({ required: false, description: 'Event name (e.g., invasion, toh, toc)' })
  declare eventName?: string

  @flags.string({ description: 'Account ID to toggle (use --all for all accounts)' })
  declare account?: string

  @flags.boolean({ description: 'Apply to all accounts' })
  declare all?: boolean

  @flags.boolean({ description: 'Enable the event (instead of toggle)' })
  declare enable?: boolean

  @flags.boolean({ description: 'Disable the event (instead of toggle)' })
  declare disable?: boolean

  @inject()
  async run(scheduledEventService: ScheduledEventService) {
    // Step 1: Get event name (from arg or prompt)
    const eventName = await this.resolveEventName()
    if (!eventName) return

    // Step 2: Get target (specific account, all, or prompt)
    const target = await this.resolveTarget()
    if (!target) return

    // Step 3: Execute toggle/enable/disable
    if (target.type === 'all') {
      await this.handleAllAccounts(scheduledEventService, eventName)
    } else {
      await this.handleSingleAccount(scheduledEventService, eventName, target.accountId)
    }
  }

  private async resolveEventName(): Promise<ScheduledEventName | null> {
    if (this.eventName) {
      const validNames = ScheduledEventAccount.getEventNames()
      if (!validNames.includes(this.eventName as ScheduledEventName)) {
        this.logger.error(`Invalid event name: ${this.eventName}`)
        this.logger.info(`Valid events: ${validNames.join(', ')}`)
        return null
      }
      return this.eventName as ScheduledEventName
    }

    // Interactive selection
    const eventNames = ScheduledEventAccount.getEventNames()
    const choices = eventNames.map((name) => ({
      name,
      message: ScheduledEventAccount.getEventLabel(name),
    }))

    const selected = await this.prompt.choice('Select an event:', choices)
    return selected as ScheduledEventName
  }

  private async resolveTarget(): Promise<
    { type: 'all' } | { type: 'single'; accountId: string } | null
  > {
    if (this.all) {
      return { type: 'all' }
    }

    if (this.account) {
      const accountExists = await Account.find(this.account)
      if (!accountExists) {
        this.logger.error(`Account not found: ${this.account}`)
        return null
      }
      return { type: 'single', accountId: this.account }
    }

    // Interactive selection
    const accounts = await Account.query().whereNull('deleted_at').orderBy('username')

    if (accounts.length === 0) {
      this.logger.error('No accounts found.')
      return null
    }

    const choices = [
      {
        name: '__all__',
        message: '🌐 All accounts',
        hint: `Apply to all ${accounts.length} accounts`,
      },
      ...accounts.map((acc) => ({
        name: acc.id,
        message: acc.username,
      })),
    ]

    const selected = await this.prompt.choice('Select account:', choices)

    if (selected === '__all__') {
      return { type: 'all' }
    }

    return { type: 'single', accountId: selected }
  }

  private async handleAllAccounts(service: ScheduledEventService, eventName: ScheduledEventName) {
    let enabled: boolean

    if (this.enable) {
      enabled = true
    } else if (this.disable) {
      enabled = false
    } else {
      // Ask user what to do
      const action = await this.prompt.choice('What do you want to do?', [
        { name: 'enable', message: '✅ Enable for all' },
        { name: 'disable', message: '❌ Disable for all' },
        { name: 'reset', message: '🔄 Reset to config default' },
      ])

      if (action === 'reset') {
        const count = await service.resetEventToDefault(eventName)
        this.logger.success(`Reset ${eventName} to default for ${count} accounts.`)
        return
      }

      enabled = action === 'enable'
    }

    const count = await service.setEventStatusForAll(eventName, enabled)
    const status = enabled ? 'enabled' : 'disabled'
    this.logger.success(
      `${ScheduledEventAccount.getEventLabel(eventName)} ${status} for ${count} accounts.`
    )
  }

  private async handleSingleAccount(
    service: ScheduledEventService,
    eventName: ScheduledEventName,
    accountId: string
  ) {
    const account = await Account.findOrFail(accountId)

    if (this.enable) {
      await service.setEventStatus(accountId, eventName, true)
      this.logger.success(
        `${ScheduledEventAccount.getEventLabel(eventName)} enabled for ${account.username}.`
      )
    } else if (this.disable) {
      await service.setEventStatus(accountId, eventName, false)
      this.logger.success(
        `${ScheduledEventAccount.getEventLabel(eventName)} disabled for ${account.username}.`
      )
    } else {
      // Toggle
      const result = await service.toggleEvent(accountId, eventName)
      const status = result.enabled ? 'enabled' : 'disabled'
      this.logger.success(
        `${ScheduledEventAccount.getEventLabel(eventName)} ${status} for ${account.username}.`
      )
    }
  }
}
