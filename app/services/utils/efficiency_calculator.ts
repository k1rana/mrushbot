export default class EfficiencyCalculator {
    /**
     * Calculate efficiency rate given gain and value
     */
    calculate(gain: number, value: number): number {
        return gain / value;
    }

    /**
     * Convert gold price to its equivalent silver value based on player level
     * @param level 
     * @param gold 
     * @return number
     */
    calcGoldValue(level: number, gold: number = 1): number {

        const base = level * 10;
        const worthPerGold = base + base * 0.2; // 20%

        return Math.round(worthPerGold * gold);
    }

    /**
     * Check if price is within the threshold rate
     */
    isExceedThreshold(thresholdRate: number, currentAmount: number, price: number): boolean {
        if (thresholdRate > 1 || thresholdRate < 0) {
            throw new Error("Threshold rate must be between 0 and 1. Example: 0.3 for 30%");
        }
        const threshold = currentAmount * thresholdRate;
        return price <= threshold;
    }
}