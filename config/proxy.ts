import env from '#start/env'

export const proxyConfig = {
    enabled: env.get('PROXY_ENABLED', false),
    driver: env.get('PROXY_DRIVER', 'static'), // 'static', 'api', etc.

    // Validation settings
    validation: {
        url: 'https://api.ipify.org?format=json', // URL to check proxy against
        timeout: env.get("PROXY_VALIDATION_TIMEOUT", 5000), // 5 seconds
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
        only: env.get('PROXY_SCHEME_ONLY', '').split(',').filter(Boolean).map(s => s.trim().toLowerCase()),
        except: env.get('PROXY_SCHEME_EXCEPT', 'socks4').split(',').filter(Boolean).map(s => s.trim().toLowerCase()),
    },

    // Drivers configuration
    drivers: {
        static: {
            // Format: "protocol://user:pass@host:port" or "host:port"
            list: env.get('PROXY_STATIC_LIST', '').split(',').filter(Boolean),
        },
        proxifly: {
            url: 'https://raw.githubusercontent.com/proxifly/free-proxy-list/refs/heads/main/proxies/all/data.txt',
            cacheDuration: 60 * 12, // 12 hours in minutes
        },
        geonode: {
            url: 'https://proxylist.geonode.com/api/proxy-list',
            cacheDuration: 60 * 12, // 12 hours in minutes
            limit: 500,
            page: 1,
            google: false,
            sortBy: 'lastChecked',
            sortType: 'desc',
            country: env.get('PROXY_GEONODE_COUNTRY', ''), // 2 char ISO code (e.g., 'US', 'SG')
            speed: env.get('PROXY_GEONODE_SPEED', 'fast') as 'slow' | 'medium' | 'fast', // slow, medium, fast
            uptime: env.get('PROXY_GEONODE_UPTIME', 75), // 0-100
            anonymity: env.get('PROXY_GEONODE_ANONYMITY', '') as 'elite' | 'transparent' | 'anonymous' | '', // elite, transparent, anonymous
        },
    },
}
