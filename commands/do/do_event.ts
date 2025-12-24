import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'
import EventService from '#services/event/event_service'

/**
 * Command untuk test EventService secara standalone.
 */
export default class DoEvent extends BaseDoCommand {
  static commandName = 'do:event'
  static description = 'Check and run all available game events'

  protected getRequiredServices() {
    return [EventService]
  }

  protected async executeAutomation(context: BrowserContext, eventService: EventService) {
    await eventService.run(context)
  }
}
