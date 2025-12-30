import env from '#start/env'

const automationConfig = {
  /**
   * Number of concurrent threads for running automation
   * Set to 1 for sequential execution
   * Default: 3
   */
  threads: env.get('AUTOMATION_THREADS', 3),

  /**
   * Main battle (arena, lair, clan_lair) settings
   */
  mainBattle: {
    /**
     * Cooldown wait threshold in seconds.
     * If cooldown <= this value, wait and refresh instead of skipping.
     * Default: 120 seconds (2 min)
     */
    cooldownWait: env.get('MAIN_BATTLE_COOLDOWN_WAIT_SECONDS', 4 * 60),
  },

  /**
   * Coliseum settings
   */
  coliseum: {
    /**
     * Max iterations for coliseum battles.
     * Default: 2
     */
    maxIterations: env.get('COLISEUM_MAX_ITERATIONS', 2),
    /**
     * If true, only run coliseum when quest available.
     * Default: true
     */
    limitedByQuest: env.get('COLISEUM_LIMITED_BY_QUEST', true),
  },
}

export default automationConfig
