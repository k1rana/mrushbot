import env from '#start/env'

export const proxyConfig = {
    enabled: env.get('PROXY_ENABLED', false),
    driver: env.get('PROXY_DRIVER', 'static'), // 'static', 'api', etc.

    // Validation settings
    validation: {
        url: 'https://api.ipify.org?format=json', // URL to check proxy against
        timeout: env.get("PROXY_VALIDATION_TIMEOUT") ?? 5000, // 5 seconds
        retries: 1,
    },

    // Rotation settings
    rotation: {
        blacklistDuration: 60 * 24, // Minutes (24 hours)
        stickiness: false, // If true, tries to keep same proxy for same session key
    },

    // Drivers configuration
    drivers: {
        static: {
            // Format: "protocol://user:pass@host:port" or "host:port"
            list: env.get('PROXY_STATIC_LIST', '').split(',').filter(Boolean),
        },
    },
}
