import { BrowserContext } from "playwright";
import TrainingService from "./training_service.js";
import logger from "@adonisjs/core/services/logger";
import { inject } from "@adonisjs/core";
import SharpenService from "./sharpen_service.js";

@inject()
export default class SmartUpgradeService {
    constructor(
        private readonly trainingService: TrainingService,
        private readonly sharpenService: SharpenService
    ) {

    }

    async run(context: BrowserContext): Promise<void> {
        const [
            trainMeta,
            sharpenMeta
        ] = await Promise.all([
            this.trainingService.calculateEfficiencyRate(context),
            this.sharpenService.calculateEfficiencyRate(context)
        ]);

        const allMeta = [
            ...trainMeta,
            ...sharpenMeta
        ];

        logger.info(allMeta);
    }
}