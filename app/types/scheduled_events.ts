/**
 * Valid scheduled event names
 */
export type ScheduledEventName =
  | 'invasion'
  | 'toh' // Tournament of Heroes
  | 'toc' // Tournament of Clans
  | 'clan_wars'
  | 'treasure_island'
  | 'siege_of_towers'
  | 'battle_for_throne'

/**
 * Get all event names
 */
export function getEventNames(): ScheduledEventName[] {
  return [
    'invasion',
    'toh',
    'toc',
    'clan_wars',
    'treasure_island',
    'siege_of_towers',
    'battle_for_throne',
  ]
}
