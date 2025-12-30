import cache from '@adonisjs/cache/services/main'
import config from '@adonisjs/core/services/config'

/**
 * Per-user config singleton.
 * Uses cache for user-specific overrides with fallback to global config.
 */
const userConfig = {
  /**
   * Get config value for specific user.
   * Falls back to global config if no user-specific override exists.
   */
  async get<T>(username: string, path: string): Promise<T> {
    const cached = await cache.get<T>({ key: `automation:${username}:${path}` })
    return cached ?? config.get<T>(`automation.${path}`)
  },

  /**
   * Set config value for specific user.
   */
  async set(username: string, path: string, value: unknown): Promise<void> {
    await cache.set({ key: `automation:${username}:${path}`, value })
  },

  /**
   * Clear all config overrides for a user.
   */
  async clear(username: string): Promise<void> {
    const keys = [
      `automation:${username}:coliseum.limitedByQuest`,
      `automation:${username}:coliseum.maxIterations`,
    ]
    for (const key of keys) {
      await cache.delete({ key })
    }
  },
}

export default userConfig
