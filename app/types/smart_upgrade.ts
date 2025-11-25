export interface EfficiencyInfo {
    param: string,
    efficiencyRate: number,
    isExceedThreshold: boolean
}

export interface TrainingInfo {
    attribute: string;      // strength, health, defense
    price: number;         // numeric value
    currency: 'gold' | 'silver';
    currentLevel: number;
    maxLevel: number;
    bonus: number;         // the +12, +3, etc.
}