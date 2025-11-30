export interface ProxyConfig {
    server: string
    username?: string
    password?: string
    bypass?: string
}

export interface ProxyDriver {
    getProxies(): Promise<ProxyConfig[]>
}
