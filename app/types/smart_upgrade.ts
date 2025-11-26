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

export interface SharpenInfo {
    itemId: string;
    currentLevel: number;
    cost: number;
    currency: 'gold' | 'silver';
}

export interface AmuletInfo {
    currentLevel: number;
    expBonusGain: number;
    silverBonusGain: number;
    statGain: number;
    price: number;
}

export interface SkillInfo {
    name: string;
    currentLevel: number;
    currency: string;
    cost: number;
}