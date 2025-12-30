/*
|--------------------------------------------------------------------------
| Environment variables service
|--------------------------------------------------------------------------
|
| The `Env.create` method creates an instance of the Env service. The
| service validates the environment variables and also cast values
| to JavaScript data types.
|
*/

import { Env } from '@adonisjs/core/env'

export default await Env.create(new URL('../', import.meta.url), {
  NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
  PORT: Env.schema.number(),
  APP_KEY: Env.schema.string(),
  HOST: Env.schema.string({ format: 'host' }),
  LOG_LEVEL: Env.schema.string(),
  PLAYWRIGHT_HEADLESS: Env.schema.boolean.optional(),

  REDIS_HOST: Env.schema.string.optional({ format: 'host' }),
  REDIS_PORT: Env.schema.number.optional(),
  REDIS_PASSWORD: Env.schema.string.optional(),

  CACHE_STORE: Env.schema.enum.optional(['default', 'memoryOnly'] as const),

  PROXY_ENABLED: Env.schema.boolean.optional(),
  PROXY_DRIVER: Env.schema.string.optional(),
  PROXY_VALIDATION_URL: Env.schema.string.optional(),
  PROXY_VALIDATION_TIMEOUT: Env.schema.number.optional(),
  PROXY_ROTATION_STICKINESS: Env.schema.boolean.optional(),
  PROXY_ROTATION_THRESHOLD: Env.schema.number.optional(),
  PROXY_STATIC_LIST: Env.schema.string.optional(),
  PROXY_DYNAMIC_URL: Env.schema.string.optional({ format: 'url' }),
  PROXY_SCHEME_ONLY: Env.schema.string.optional(), // Comma separated: http,https,socks5
  PROXY_SCHEME_EXCEPT: Env.schema.string.optional(), // Comma separated: socks4
  PROXY_URL_SOURCE: Env.schema.string.optional(), // Multiple URLs separated by |||
  PROXY_URL_DEFAULT_SCHEME: Env.schema.string.optional(),

  AUTOMATION_THREADS: Env.schema.number.optional(),
  MAIN_BATTLE_COOLDOWN_WAIT_SECONDS: Env.schema.number.optional(),
  COLISEUM_MAX_ITERATIONS: Env.schema.number.optional(),
  COLISEUM_LIMITED_BY_QUEST: Env.schema.boolean.optional(),

  // Scheduled Events Defaults
  SCHEDULED_INVASION_ENABLED: Env.schema.boolean.optional(),
  SCHEDULED_TOH_ENABLED: Env.schema.boolean.optional(),
  SCHEDULED_TOC_ENABLED: Env.schema.boolean.optional(),
  SCHEDULED_CW_ENABLED: Env.schema.boolean.optional(),
  SCHEDULED_TI_ENABLED: Env.schema.boolean.optional(),
  SCHEDULED_SOT_ENABLED: Env.schema.boolean.optional(),
  SCHEDULED_BFT_ENABLED: Env.schema.boolean.optional(),
})
