import env from '#start/env'
import { defineConfig, store, drivers } from '@adonisjs/cache'
import { isRedisConfigured } from '#config/redis'

const cacheConfig = defineConfig({
  default: env.get('CACHE_STORE', 'default'),

  stores: {
    memoryOnly: store().useL1Layer(drivers.memory()),

    default: isRedisConfigured
      ? store()
          .useL1Layer(drivers.memory())
          .useL2Layer(
            drivers.redis({
              connectionName: 'main',
            })
          )
      : store().useL1Layer(drivers.memory()),
  },
})

export default cacheConfig

declare module '@adonisjs/cache/types' {
  interface CacheStores extends InferStores<typeof cacheConfig> {}
}
