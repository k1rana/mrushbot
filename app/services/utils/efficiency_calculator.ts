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
}