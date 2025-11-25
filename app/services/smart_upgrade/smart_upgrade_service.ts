import { BrowserContext } from "playwright";
import TrainingService from "./training_service.js";
import logger from "@adonisjs/core/services/logger";
import { inject } from "@adonisjs/core";

@inject()
export default class SmartUpgradeService {
    constructor(
        private readonly trainingService: TrainingService
    ) {

    }

    async run(context: BrowserContext): Promise<void> {
        const page = await context.newPage();

        const [
            trainMeta
        ] = await Promise.all([
            this.trainingService.calculateEfficiencyRate(page)
        ]);

        const allMeta = [
            ...trainMeta
        ];

        logger.info(allMeta);
    }
}