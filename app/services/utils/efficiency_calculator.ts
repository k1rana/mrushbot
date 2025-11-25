export default class EfficiencyCalculator {
    constructor() {

    }

    calculate(growth: number, normalizedPrice: number): number {
        return growth / normalizedPrice;
    }

    normalizeGoldPrice(level: number, gold: number = 1): number {

        const base = level * 10;
        const worthPerGold = base + base * 0.2; // 20%

        return Math.round(worthPerGold * gold);
    }
}