import { type Page } from 'playwright'

/**
 * Interface for events that have Battle Pass functionality.
 */
export interface HasBattlePassInterface {
  readonly eventPath: string
  claimBattlePassRewards(page: Page): Promise<number>
}

/**
 * Type guard untuk check apakah object implement HasBattlePass
 */
export function hasBattlePass<T extends { eventPath: string }>(
  event: T
): event is T & HasBattlePassInterface {
  return 'claimBattlePassRewards' in event
}
