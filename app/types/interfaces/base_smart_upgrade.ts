import { EfficiencyInfo } from "#types/smart_upgrade";
import { BrowserContext } from "playwright";

export interface BaseSmartUpgrade {
    calculateEfficiencyRate(context: BrowserContext): Promise<EfficiencyInfo[]>;
}