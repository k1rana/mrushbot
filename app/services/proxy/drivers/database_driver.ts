import { ProxyDriver, ProxyConfig } from '#types/proxy'
import Proxy from '#models/proxy'

export default class DatabaseProxyDriver implements ProxyDriver {
    async getProxies(): Promise<ProxyConfig[]> {
        const proxies = await Proxy.query().where('is_active', true)

        return proxies.map((proxy): ProxyConfig => {
            return {
                server: proxy.server,
                username: proxy.username,
                password: proxy.password,
            }
        })
    }
}
