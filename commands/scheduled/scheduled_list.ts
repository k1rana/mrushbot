import { BaseCommand } from '@adonisjs/core/ace'
import { CommandOptions } from '@adonisjs/core/types/ace'
import { inject } from '@adonisjs/core'
import ScheduledEventService from '#services/core/scheduled_event_service'
import ScheduledEventAccount from '#models/scheduled_event_account'
import scheduledConfig from '#config/scheduled'

export default class ScheduledList extends BaseCommand {
  static commandName = 'scheduled:list'
  static description = 'List scheduled event status for all accounts'

  static options: CommandOptions = {
    startApp: true,
  }

  @inject()
  async run(scheduledEventService: ScheduledEventService) {
    const overview = await scheduledEventService.getStatusOverview()
    const eventNames = ScheduledEventAccount.getEventNames()

    if (overview.length === 0) {
      this.logger.info('No accounts found.')
      return
    }

    // Print config defaults first
    this.logger.info('')
    this.logger.info(this.colors.bold('Config Defaults:'))
    for (const eventName of eventNames) {
      const config = scheduledConfig.events[eventName]
      const status = config.defaultEnabled ? this.colors.green('✓') : this.colors.red('✗')
      this.logger.info(`  ${status} ${ScheduledEventAccount.getEventLabel(eventName)}`)
    }

    // Print header
    this.logger.info('')
    this.logger.info(this.colors.bold('Account Status:'))
    this.logger.info(this.colors.dim('─'.repeat(80)))

    // Build header row
    const eventHeaders = eventNames.map((e) => this.getShortLabel(e))
    const headerRow =
      this.padRight('Account', 30) + eventHeaders.map((h) => this.padCenter(h, 8)).join('')
    this.logger.info(this.colors.bold(headerRow))
    this.logger.info(this.colors.dim('─'.repeat(80)))

    // Print each account
    for (const { account, events } of overview) {
      const cells = eventNames.map((eventName) => {
        const { enabled, isOverride } = events[eventName]
        if (enabled) {
          return isOverride ? this.colors.green('✓*') : this.colors.green('✓')
        } else {
          return isOverride ? this.colors.red('✗*') : this.colors.red('✗')
        }
      })

      const row =
        this.padRight(account.username, 30) + cells.map((c) => this.padCenter(c, 8)).join('')
      this.logger.info(row)
    }

    // Legend
    this.logger.info('')
    this.logger.info(
      this.colors.dim(
        'Legend: ✓ = enabled, ✗ = disabled, * = override (differs from config default)'
      )
    )
  }

  private getShortLabel(eventName: string): string {
    const shorts: Record<string, string> = {
      invasion: 'INV',
      toh: 'TOH',
      toc: 'TOC',
      clan_wars: 'CW',
      treasure_island: 'TI',
      siege_of_towers: 'SOT',
      battle_for_throne: 'BFT',
    }
    return shorts[eventName] || eventName.slice(0, 3).toUpperCase()
  }

  private padRight(str: string, len: number): string {
    return str.length >= len ? str.slice(0, len) : str + ' '.repeat(len - str.length)
  }

  private padCenter(str: string, len: number): string {
    // Account for ANSI color codes
    // eslint-disable-next-line no-control-regex
    const visibleLength = str.replace(/\x1b\[[0-9;]*m/g, '').length
    const padding = Math.max(0, len - visibleLength)
    const left = Math.floor(padding / 2)
    const right = padding - left
    return ' '.repeat(left) + str + ' '.repeat(right)
  }
}
