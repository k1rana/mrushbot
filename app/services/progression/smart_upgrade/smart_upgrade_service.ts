import { BrowserContext } from 'playwright'
import TrainingService from './training_service.js'
import { userLogger } from '#services/utils/user_logger'
import { inject } from '@adonisjs/core'
import SharpenService from './sharpen_service.js'
import AmuletService from './amulet_service.js'
import SkillService from './skill_service.js'
import TaskService from '#services/progression/task_service'

@inject()
export default class SmartUpgradeService {
  constructor(
    private readonly trainingService: TrainingService,
    private readonly sharpenService: SharpenService,
    private readonly amuletService: AmuletService,
    private readonly skillService: SkillService,
    private readonly taskService: TaskService
  ) {}

  async run(context: BrowserContext): Promise<void> {
    const bestOption = await this.getBestOption(context)

    if (!bestOption) {
      userLogger.info(context, 'No smart upgrade options exceed the efficiency threshold.')
      return
    }

    await this.executeUpgrade(context, bestOption)
  }

  async runUntilComplete(context: BrowserContext): Promise<void> {
    let iteration = 0
    const maxIterations = 100 // Safety limit

    while (iteration < maxIterations) {
      iteration++
      userLogger.info(context, `Smart Upgrade iteration ${iteration}`)

      const page = await context.newPage()
      const isTaskAvailable = await this.taskService.checkDailyTask(
        {
          hasTitle: 'attributes',
          maxProgress: 3,
        },
        page
      )
      await page.close()

      userLogger.info(context, `Smart Upgrade task availability: ${isTaskAvailable}`)

      if (!isTaskAvailable) {
        userLogger.info(context, 'Smart Upgrade task is on cooldown or not available. Stopping.')
        return
      }

      const bestOption = await this.getBestOption(context)

      if (!bestOption) {
        userLogger.info(
          context,
          'No smart upgrade options exceed the efficiency threshold. Stopping.'
        )
        return
      }

      userLogger.info(
        context,
        `Best option: ${bestOption.param} with efficiency rate ${bestOption.efficiencyRate}`
      )

      await this.executeUpgrade(context, bestOption)

      // Small delay between iterations
      await context.newPage().then((p) => p.waitForTimeout(1000).then(() => p.close()))
    }

    userLogger.warn(context, `Reached maximum iterations (${maxIterations}). Stopping.`)
  }

  private async getBestOption(context: BrowserContext) {
    const [trainMeta, sharpenMeta, amuletMeta, skillMeta] = await Promise.all([
      this.trainingService.calculateEfficiencyRate(context),
      this.sharpenService.calculateEfficiencyRate(context),
      this.amuletService.calculateEfficiencyRate(context),
      this.skillService.calculateEfficiencyRate(context),
    ])

    const allMeta = [...trainMeta, ...sharpenMeta, ...amuletMeta, ...skillMeta]
      .filter((meta) => meta.isExceedThreshold)
      .sort((a, b) => b.efficiencyRate - a.efficiencyRate)

    return allMeta[0]
  }

  private async executeUpgrade(context: BrowserContext, bestOption: { param: string }) {
    const [key, value] = bestOption.param.split(':')

    const page = await context.newPage()

    try {
      switch (key) {
        case 'train':
          await this.trainingService.upgrade(value, page)
          break

        case 'sharpen':
          await this.sharpenService.upgrade(value, page)
          break

        case 'amulet':
          await this.amuletService.upgrade(page)
          break

        case 'skill':
          await this.skillService.upgrade(value, page)
          break
      }
    } finally {
      await page.close()
    }
  }
}
