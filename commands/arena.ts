import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

export default class Arena extends BaseCommand {
  static commandName = 'arena'
  static description = ''

  static options: CommandOptions = {}

  async run() {
    const uhuy = this.logger.await('lah');
    uhuy.start();
    await new Promise((resolve) => setTimeout(resolve, 4000));
    uhuy.stop();
    this.logger.info('Hello world from "Arena"')
  }
}