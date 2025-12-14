import type { ScheduledEventName } from '#types/scheduled_events'

/**
 * Configuration for scheduled game events
 *
 * - defaultEnabled: If no ScheduledEventAccount record exists, use this value
 * - events: List of events with their metadata
 */

import env from '#start/env'

type EventConfig = {
  label: string
  defaultEnabled: boolean
}

const scheduledConfig: {
  events: Record<ScheduledEventName, EventConfig>
} = {
  events: {
    invasion: {
      label: 'Invasion',
      defaultEnabled: env.get('SCHEDULED_INVASION_ENABLED', true),
    },
    toh: {
      label: 'Tournament of Heroes',
      defaultEnabled: env.get('SCHEDULED_TOH_ENABLED', true),
    },
    toc: {
      label: 'Tournament of Clans',
      defaultEnabled: env.get('SCHEDULED_TOC_ENABLED', true),
    },
    clan_wars: {
      label: 'Clan Wars',
      defaultEnabled: env.get('SCHEDULED_CW_ENABLED', false), // Disabled by default
    },
    treasure_island: {
      label: 'Treasure Island',
      defaultEnabled: env.get('SCHEDULED_TI_ENABLED', true),
    },
    siege_of_towers: {
      label: 'Siege of Towers',
      defaultEnabled: env.get('SCHEDULED_SOT_ENABLED', true),
    },
    battle_for_throne: {
      label: 'Battle for Throne',
      defaultEnabled: env.get('SCHEDULED_BFT_ENABLED', true),
    },
  },
}

export default scheduledConfig
