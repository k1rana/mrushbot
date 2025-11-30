import { ProxyDriver, ProxyConfig } from '#types/proxy'
import { proxyConfig } from '#config/proxy'

export default class StaticProxyDriver implements ProxyDriver {
    async getProxies(): Promise<ProxyConfig[]> {
        const rawList = proxyConfig.drivers.static.list

        console.log('Static proxy list:', rawList);

        return rawList.map((proxyString): ProxyConfig | null => {
            try {
                // Handle "protocol://user:pass@host:port" or "host:port"
                let url: URL
                if (!proxyString.includes('://')) {
                    url = new URL(`http://${proxyString}`)
                } else {
                    url = new URL(proxyString)
                }

                const port = url.port ? `:${url.port}` : ''

                return {
                    server: `${url.protocol}//${url.hostname}${port}`,
                    username: url.username ? decodeURIComponent(url.username) : undefined,
                    password: url.password ? decodeURIComponent(url.password) : undefined,
                }
            } catch (e) {
                return null
            }
        }).filter((p): p is ProxyConfig => p !== null)
    }
}
