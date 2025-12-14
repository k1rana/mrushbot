import { BaseCommand, args } from '@adonisjs/core/ace'
import ace from '@adonisjs/core/services/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { inject } from '@adonisjs/core'
import AuthCheck from '../auth/auth_check.js'
import PlaywrightService from '#services/core/playwright_service'
import ScheduledEventService from '#services/core/scheduled_event_service'
import ScheduledEventAccount, { type ScheduledEventName } from '#models/scheduled_event_account'
import automationConfig from '#config/automation'
import { BrowserContext } from 'playwright'
import pLimit from 'p-limit'

// Import scheduled event services
import InvasionService from '#services/battle/invasion_service'

export default class ScheduledRun extends BaseCommand {
  static commandName = 'scheduled:run'
  static description = 'Run a scheduled event for enabled accounts'

  static options: CommandOptions = {
    startApp: true,
  }

  @args.string({ required: false, description: 'Event name (e.g., invasion, toh, toc)' })
  declare eventName?: string

  private playwrightService!: PlaywrightService
  private scheduledEventService!: ScheduledEventService

  // Event services
  private invasionService!: InvasionService

  @inject()
  async prepare(
    playwrightService: PlaywrightService,
    scheduledEventService: ScheduledEventService,
    invasionService: InvasionService
  ) {
    this.playwrightService = playwrightService
    this.scheduledEventService = scheduledEventService
    this.invasionService = invasionService
  }

  async run() {
    // Step 1: Resolve event name
    const eventName = await this.resolveEventName()
    if (!eventName) return

    // Step 2: Get enabled accounts for this event
    const accounts = await this.scheduledEventService.getEnabledAccounts(eventName)

    if (accounts.length === 0) {
      this.logger.warning(
        `No accounts enabled for ${ScheduledEventAccount.getEventLabel(eventName)}.`
      )
      this.logger.info('Use "node ace scheduled:toggle" to enable accounts.')
      return
    }

    this.logger.info(
      `Running ${ScheduledEventAccount.getEventLabel(eventName)} for ${accounts.length} account(s)...`
    )

    // Step 3: Run with concurrency limit
    const threadCount = automationConfig.threads
    const limiter = pLimit(threadCount)

    await Promise.all(
      accounts.map((account) =>
        limiter(() => this.runForAccount(account.username, account.password, eventName))
      )
    )

    this.logger.info(
      `${ScheduledEventAccount.getEventLabel(eventName)} completed for all accounts.`
    )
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

    const selected = await this.prompt.choice('Select an event to run:', choices)
    return selected as ScheduledEventName
  }

  private async runForAccount(
    username: string,
    password: string,
    eventName: ScheduledEventName
  ): Promise<void> {
    try {
      // Validate credentials
      const authCheck = (await ace.exec('auth:check', [
        '--username',
        username,
        '--password',
        password,
      ])) as AuthCheck

      if (!authCheck.isValidCredential()) {
        this.logger.error(`${username} has invalid credentials. Skipping.`)
        return
      }

      const context = await this.playwrightService.getContext('mrush.net', username)

      this.logger.info(`Starting ${eventName} for ${username}`)

      await this.executeEvent(context, eventName)

      this.logger.info(`Finished ${eventName} for ${username}`)
    } catch (error) {
      this.logger.error(`Error running ${eventName} for ${username}: ${error}`)
    }
  }

  private async executeEvent(
    context: BrowserContext,
    eventName: ScheduledEventName
  ): Promise<void> {
    switch (eventName) {
      case 'invasion':
        await this.invasionService.run(context)
        break

      case 'toh':
        // TODO: Implement TOH service
        this.logger.warning('Tournament of Heroes service not yet implemented.')
        break

      case 'toc':
        // TODO: Implement TOC service
        this.logger.warning('Tournament of Clans service not yet implemented.')
        break

      case 'clan_wars':
        // TODO: Implement Clan Wars service
        this.logger.warning('Clan Wars service not yet implemented.')
        break

      case 'treasure_island':
        // TODO: Implement Treasure Island service
        this.logger.warning('Treasure Island service not yet implemented.')
        break

      case 'siege_of_towers':
        // TODO: Implement Siege of Towers service
        this.logger.warning('Siege of Towers service not yet implemented.')
        break

      case 'battle_for_throne':
        // TODO: Implement Battle for Throne service
        this.logger.warning('Battle for Throne service not yet implemented.')
        break

      default:
        this.logger.error(`Unknown event: ${eventName}`)
    }
  }
}
