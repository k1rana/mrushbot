interface ParsedProxy {
    host: string
    port: number
    scheme: string
    username?: string
    password?: string
}

export default class ProxyParser {
    private static KNOWN_SCHEMES = ['http', 'https', 'socks4', 'socks5']
    private static PORT_RANGE = { min: 1, max: 65535 }

    /**
     * Parse file content (auto-detect format)
     */
    static parseFileContent(content: string, defaultScheme: string = 'http'): ParsedProxy[] {
        const lines = content.split('\n').filter((l) => l.trim())
        if (lines.length === 0) return []

        const proxies: ParsedProxy[] = []
        const isCSV = this.detectCSVFormat(lines[0])

        for (const line of lines) {
            const proxy = isCSV
                ? this.parseCSVLine(line, defaultScheme)
                : this.parseTxtLine(line, defaultScheme)

            if (proxy) proxies.push(proxy)
        }

        return proxies
    }

    /**
     * Detect if content is CSV format
     */
    private static detectCSVFormat(firstLine: string): boolean {
        return firstLine.includes(',') || firstLine.includes(';')
    }

    /**
     * Parse TXT line (one proxy per line)
     */
    private static parseTxtLine(line: string, defaultScheme: string): ParsedProxy | null {
        line = line.trim()
        if (!line || line.startsWith('#')) return null

        // Try full URL format
        const urlProxy = this.tryParseURL(line)
        if (urlProxy) {
            // Override scheme with default if it was http and default is different
            if (urlProxy.scheme === 'http' && defaultScheme !== 'http') {
                urlProxy.scheme = defaultScheme
            }
            return urlProxy
        }

        // Try host:port format
        const hostPortProxy = this.tryParseHostPort(line)
        if (hostPortProxy) {
            return {
                ...hostPortProxy,
                scheme: defaultScheme,
            }
        }

        return null
    }

    /**
     * Parse CSV line
     */
    private static parseCSVLine(line: string, defaultScheme: string): ParsedProxy | null {
        const fields = line.split(/[,;]/).map((f) => f.trim()).filter(Boolean)
        if (fields.length === 0) return null

        const detected: Partial<ParsedProxy> = { scheme: defaultScheme }
        const remaining: string[] = []

        for (const field of fields) {
            // Try parsing as complete formats first
            if (this.tryParseCompleteField(field, detected)) continue

            // Field-by-field detection
            if (this.tryAssignPort(field, detected)) continue
            if (this.tryAssignScheme(field, detected)) continue
            if (this.tryAssignHost(field, detected)) continue

            // Collect remaining for username/password
            remaining.push(field)
        }

        // Assign credentials if not already set
        this.assignCredentials(remaining, detected)

        return this.validateProxy(detected) ? (detected as ParsedProxy) : null
    }

    /**
     * Try to parse field as complete proxy format (URL, auth@host:port, host:port)
     */
    private static tryParseCompleteField(field: string, detected: Partial<ParsedProxy>): boolean {
        // Full URL
        if (field.includes('://')) {
            const proxy = this.tryParseURL(field)
            if (proxy) {
                Object.assign(detected, proxy)
                return true
            }
        }

        // user:pass@host:port
        if (field.includes('@')) {
            const match = field.match(/^([^:]+):([^@]+)@(.+):(\d+)$/)
            if (match) {
                const [, user, pass, host, port] = match
                detected.username = user
                detected.password = pass
                detected.host = host
                detected.port = parseInt(port)
                return true
            }
        }

        // host:port
        if (field.includes(':') && !field.includes('://')) {
            const proxy = this.tryParseHostPort(field)
            if (proxy) {
                detected.host = proxy.host
                detected.port = proxy.port
                return true
            }
        }

        return false
    }

    /**
     * Try to parse as URL
     */
    private static tryParseURL(value: string): ParsedProxy | null {
        try {
            const url = new URL(value)
            return {
                host: url.hostname,
                port: parseInt(url.port) || 80,
                scheme: url.protocol.replace(':', ''),
                username: url.username ? decodeURIComponent(url.username) : undefined,
                password: url.password ? decodeURIComponent(url.password) : undefined,
            }
        } catch {
            return null
        }
    }

    /**
     * Try to parse as host:port
     */
    private static tryParseHostPort(value: string): { host: string; port: number } | null {
        const parts = value.split(':')
        if (parts.length !== 2) return null

        const port = parseInt(parts[1])
        if (!this.isValidPort(port)) return null
        if (!this.isHostPattern(parts[0])) return null

        return { host: parts[0], port }
    }

    /**
     * Try to assign port from field
     */
    private static tryAssignPort(field: string, detected: Partial<ParsedProxy>): boolean {
        if (!/^\d+$/.test(field)) return false

        const port = parseInt(field)
        if (this.isValidPort(port)) {
            detected.port = port
            return true
        }
        return false
    }

    /**
     * Try to assign scheme from field
     */
    private static tryAssignScheme(field: string, detected: Partial<ParsedProxy>): boolean {
        const scheme = field.toLowerCase()
        if (this.KNOWN_SCHEMES.includes(scheme)) {
            detected.scheme = scheme
            return true
        }
        return false
    }

    /**
     * Try to assign host from field
     */
    private static tryAssignHost(field: string, detected: Partial<ParsedProxy>): boolean {
        if (this.isHostPattern(field)) {
            detected.host = field
            return true
        }
        return false
    }

    /**
     * Assign username/password from remaining fields
     */
    private static assignCredentials(remaining: string[], detected: Partial<ParsedProxy>): void {
        if (!detected.username && remaining.length > 0) {
            detected.username = remaining[0]
        }
        if (!detected.password && remaining.length > 1) {
            detected.password = remaining[1]
        }
    }

    /**
     * Validate proxy has required fields
     */
    private static validateProxy(proxy: Partial<ParsedProxy>): boolean {
        return !!(proxy.host && proxy.port && proxy.scheme)
    }

    /**
     * Check if port is valid
     */
    private static isValidPort(port: number): boolean {
        return port >= this.PORT_RANGE.min && port <= this.PORT_RANGE.max
    }

    /**
     * Check if string looks like a host (domain or IP)
     */
    private static isHostPattern(value: string): boolean {
        // IP pattern
        if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value)) {
            return true
        }

        // Domain pattern (contains dot and valid chars)
        if (/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(value)) {
            return true
        }

        return false
    }
}
