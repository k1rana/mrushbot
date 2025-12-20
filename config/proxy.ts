import env from '#start/env'

export const proxyConfig = {
  enabled: env.get('PROXY_ENABLED', false),
  driver: env.get('PROXY_DRIVER', 'static'), // 'static', 'api', etc.

  // Validation settings
  validation: {
    url: env.get('PROXY_VALIDATION_URL', 'https://api.ipify.org?format=json'), // URL to check proxy against
    timeout: env.get('PROXY_VALIDATION_TIMEOUT', 5000), // 5 seconds
    retries: 1,
    concurrency: 10, // Number of concurrent proxy checks
  },

  // Rotation settings
  rotation: {
    blacklistDuration: 60 * 24, // Minutes (24 hours)

    // If true, tries to keep same proxy for same session key
    stickiness: env.get('PROXY_ROTATION_STICKINESS', false),

    // Minimum proxies required to enable strict rotation. Below this, random selection is used.
    threshold: env.get('PROXY_ROTATION_THRESHOLD', 5),
  },

  // Filtering settings
  filters: {
    only: env
      .get('PROXY_SCHEME_ONLY', '')
      .split(',')
      .filter(Boolean)
      .map((s) => s.trim().toLowerCase()),
    except: env
      .get('PROXY_SCHEME_EXCEPT', 'socks4')
      .split(',')
      .filter(Boolean)
      .map((s) => s.trim().toLowerCase()),
  },

  // Drivers configuration
  drivers: {
    static: {
      // Format: "protocol://user:pass@host:port" or "host:port"
      list: env.get('PROXY_STATIC_LIST', '').split(',').filter(Boolean),
    },
    url: {
      // Multiple URLs supported, separated by |||
      // Example: "https://url1.com/proxies.txt|||https://url2.com/list.txt"
      urls: env
        .get(
          'PROXY_URL_SOURCE',
          'https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/all.txt'
        )
        .split('|||')
        .map((u) => u.trim())
        .filter(Boolean),
      cacheDuration: 60 * 12, // 12 hours in minutes
      defaultScheme: env.get('PROXY_URL_DEFAULT_SCHEME', 'http'), // Default scheme for proxies without scheme
    },
  },
}
