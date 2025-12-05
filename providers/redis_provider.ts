import { ApplicationService } from '@adonisjs/core/types'
import { isRedisConfigured } from '#config/redis'
import BaseRedisProvider from '@adonisjs/redis/redis_provider'

export default class RedisProvider extends BaseRedisProvider {
    constructor(protected app: ApplicationService) {
        super(app)
    }

    /**
     * Register Redis only if configured
     */
    register() {
        if (!isRedisConfigured) {
            return
        }
        super.register()
    }

    /**
     * Boot Redis only if configured
     */
    async boot() {
        if (!isRedisConfigured) {
            return
        }
        await super.boot()
    }

    /**
     * Shutdown Redis only if it was registered
     */
    async shutdown() {
        if (!isRedisConfigured) {
            return
        }
        await super.shutdown()
    }
}
