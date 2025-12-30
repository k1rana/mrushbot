import { ProxyDriver, ProxyConfig } from '#types/proxy'
import { proxyConfig } from '#config/proxy'
import StaticProxyDriver from './static_driver.js'
import DatabaseProxyDriver from './database_driver.js'
import UrlDriver from './url_driver.js'
import logger from '@adonisjs/core/services/logger'
import cache from '@adonisjs/cache/services/main'
import { request, devices } from 'playwright'
import { Mutex } from 'async-mutex'

// Represents a caller waiting for a proxy
interface ProxyWaiter {
  resolve: (proxy: ProxyConfig | undefined) => void
  reject: (error: Error) => void
}

// Represents a proxy lease (active usage)
interface ProxyLease {
  leaseId: string
  acquiredAt: number // timestamp
}

// Lease configuration
const LEASE_CONFIG = {
  maxConcurrentPerProxy: 2, // Max contexts using same proxy
  leaseTimeoutMs: 10 * 60 * 1000, // 10 minutes auto-expire
}

export default class ProxyService {
  private driver: ProxyDriver
  private stackMutex = new Mutex()
  private validatedProxyStack: ProxyConfig[] = []
  private waiters: ProxyWaiter[] = []
  private validationInProgress = false

  // Lease tracking: proxyKey -> active leases
  private activeLeases: Map<string, ProxyLease[]> = new Map()

  constructor() {
    // Initialize driver based on config
    switch (proxyConfig.driver) {
      case 'database':
        this.driver = new DatabaseProxyDriver()
        break
      case 'url':
        this.driver = new UrlDriver()
        break
      case 'static':
      default:
        this.driver = new StaticProxyDriver()
        break
    }
  }

  /**
   * Get a working proxy with lease tracking.
   * Returns proxy and leaseId for later release.
   */
  async getProxy(): Promise<{ proxy: ProxyConfig; leaseId: string } | undefined> {
    // 1. Try to find a proxy with available lease slots
    const leasedProxy = await this.tryGetLeasedProxy()
    if (leasedProxy) {
      return leasedProxy
    }

    // 2. Try to get from validated stack (new proxy)
    const stackProxy = await this.tryPopFromStack()
    if (stackProxy) {
      const leaseId = await this.acquireLease(stackProxy)
      logger.info(
        `Returning proxy from stack: ${stackProxy.server} (${stackProxy.username || 'no-auth'}) - lease: ${leaseId}`
      )
      return { proxy: stackProxy, leaseId }
    }

    // 3. Stack is empty - either join existing validation or start new one
    if (!this.validationInProgress) {
      this.startValidation()
    }

    // 4. Wait for a proxy to become available
    const waitedProxy = await this.waitForProxy()
    if (waitedProxy) {
      const leaseId = await this.acquireLease(waitedProxy)
      return { proxy: waitedProxy, leaseId }
    }

    return undefined
  }

  /**
   * Release a proxy lease (call when done using proxy)
   */
  async releaseProxy(proxy: ProxyConfig, leaseId: string): Promise<void> {
    const proxyKey = this.getProxyKey(proxy)

    await this.stackMutex.runExclusive(() => {
      const leases = this.activeLeases.get(proxyKey) || []
      const index = leases.findIndex((l) => l.leaseId === leaseId)

      if (index !== -1) {
        leases.splice(index, 1)
        logger.debug(
          `Released lease ${leaseId} for proxy ${proxy.server} - ${leases.length} active`
        )

        if (leases.length === 0) {
          this.activeLeases.delete(proxyKey)
          // Return proxy to stack for reuse
          this.validatedProxyStack.push(proxy)
          logger.debug(`Proxy ${proxy.server} returned to stack`)
        } else {
          this.activeLeases.set(proxyKey, leases)
        }
      }
    })
  }

  /**
   * Try to get a proxy that already has a lease but has available slots
   */
  private async tryGetLeasedProxy(): Promise<{ proxy: ProxyConfig; leaseId: string } | undefined> {
    return this.stackMutex.runExclusive(() => {
      const now = Date.now()

      for (const [proxyKey, leases] of this.activeLeases.entries()) {
        // Clean expired leases
        const validLeases = leases.filter((l) => now - l.acquiredAt < LEASE_CONFIG.leaseTimeoutMs)
        this.activeLeases.set(proxyKey, validLeases)

        // Check if has available slot
        if (validLeases.length < LEASE_CONFIG.maxConcurrentPerProxy) {
          // Find the proxy in stack or reconstruct from key
          const [server, username] = proxyKey.split('|||')
          const proxy: ProxyConfig = { server, username: username || undefined }

          const leaseId = this.generateLeaseId()
          validLeases.push({ leaseId, acquiredAt: now })
          this.activeLeases.set(proxyKey, validLeases)

          logger.debug(
            `Reusing proxy ${server} - lease ${leaseId} (${validLeases.length}/${LEASE_CONFIG.maxConcurrentPerProxy})`
          )
          return { proxy, leaseId }
        }
      }

      return undefined
    })
  }

  /**
   * Acquire a lease for a proxy
   */
  private async acquireLease(proxy: ProxyConfig): Promise<string> {
    const proxyKey = this.getProxyKey(proxy)
    const leaseId = this.generateLeaseId()

    await this.stackMutex.runExclusive(() => {
      const leases = this.activeLeases.get(proxyKey) || []
      leases.push({ leaseId, acquiredAt: Date.now() })
      this.activeLeases.set(proxyKey, leases)
    })

    return leaseId
  }

  /**
   * Generate unique lease ID
   */
  private generateLeaseId(): string {
    return `lease_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  }

  /**
   * Try to pop a proxy from the stack (thread-safe)
   */
  private async tryPopFromStack(): Promise<ProxyConfig | undefined> {
    return this.stackMutex.runExclusive(() => {
      if (this.validatedProxyStack.length > 0) {
        return this.validatedProxyStack.shift()
      }
      return undefined
    })
  }

  /**
   * Push a proxy to the stack and notify a waiter (thread-safe)
   */
  private async pushToStackAndNotify(proxy: ProxyConfig): Promise<void> {
    await this.stackMutex.runExclusive(() => {
      // If there's a waiter, give proxy directly to them
      if (this.waiters.length > 0) {
        const waiter = this.waiters.shift()!
        waiter.resolve(proxy)
        logger.info(
          `Gave proxy directly to waiter: ${proxy.server} (${proxy.username || 'no-auth'})`
        )
      } else {
        // No waiters, add to stack
        this.validatedProxyStack.push(proxy)
        logger.debug(
          `Added proxy to stack: ${proxy.server} (${proxy.username || 'no-auth'}) - total: ${this.validatedProxyStack.length}`
        )
      }
    })
  }

  /**
   * Wait for a proxy to become available
   */
  private waitForProxy(): Promise<ProxyConfig | undefined> {
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject })
    })
  }

  /**
   * Notify all remaining waiters that no proxy is available
   */
  private notifyWaitersNoProxy(): void {
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift()!
      waiter.resolve(undefined)
    }
  }

  /**
   * Start background validation process
   */
  private startValidation(): void {
    this.validationInProgress = true
    this.runValidation()
      .catch((error: Error) => {
        logger.error('Proxy validation error:', error)
      })
      .finally(() => {
        this.validationInProgress = false
        // Notify any remaining waiters that validation is done
        this.notifyWaitersNoProxy()
      })
  }

  /**
   * Run validation process - validates proxies and pushes valid ones to stack/waiters
   */
  private async runValidation(): Promise<void> {
    if (!proxyConfig.enabled) {
      return
    }

    const allProxies = await this.driver.getProxies()
    if (allProxies.length === 0) {
      logger.warn('Proxy enabled but no proxies found in driver.')
      return
    }

    // 0. Filter by Scheme (Only/Except)
    const filteredProxies = this.filterByScheme(allProxies)
    if (filteredProxies.length === 0) {
      logger.warn('No proxies matched the scheme filter.')
      return
    }

    // 1. Filter out blacklisted proxies
    const availableProxies = await this.filterBlacklisted(filteredProxies)

    if (availableProxies.length === 0) {
      logger.warn('All proxies are currently blacklisted.')
      return
    }

    // 2. Determine candidates based on rotation strategy
    let candidates: ProxyConfig[]
    // Default threshold to 5 if not set
    const threshold = proxyConfig.rotation.threshold
    const useStrictRotation = availableProxies.length >= threshold

    if (useStrictRotation) {
      // Strict Rotation: Filter out used proxies
      candidates = await this.filterUsed(availableProxies)

      // If all available proxies have been used, reset the cycle
      if (candidates.length === 0) {
        logger.info('All proxies used. Resetting rotation cycle.')
        await this.resetUsedProxies()
        candidates = availableProxies
      }
    } else {
      // Random Strategy: Use all available proxies
      candidates = [...availableProxies]
    }

    // Shuffle candidates to ensure randomness (Fisher-Yates shuffle)
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[candidates[i], candidates[j]] = [candidates[j], candidates[i]]
    }

    // 3. Validate proxies concurrently and push valid ones to stack/waiters
    const concurrency = proxyConfig.validation.concurrency || 10
    const BUFFER_SIZE = 3 // Stop validation when we have this many proxies in stack

    for (let i = 0; i < candidates.length; i += concurrency) {
      // Early termination: stop if stack is full and no waiters waiting
      const shouldStop = await this.stackMutex.runExclusive(() => {
        return this.validatedProxyStack.length >= BUFFER_SIZE && this.waiters.length === 0
      })

      if (shouldStop) {
        logger.info(
          `Validation stopped early - stack has ${this.validatedProxyStack.length} proxies, no waiters`
        )
        break
      }

      const batch = candidates.slice(i, i + concurrency)

      // Run all proxy checks in parallel - each valid one goes to stack/waiter immediately
      await Promise.all(
        batch.map(async (proxy) => {
          const isValid = await this.checkProxy(proxy)
          if (isValid) {
            if (useStrictRotation) {
              await this.markAsUsed(proxy)
            }
            // Push to stack or notify waiter immediately
            await this.pushToStackAndNotify(proxy)
          } else {
            // Blacklist failed proxy
            await this.blacklistProxy(proxy)
          }
        })
      )
    }

    logger.debug('Proxy validation batch completed')
  }

  /**
   * Validate a proxy by making a request
   */
  public async checkProxy(proxy: ProxyConfig, abortSignal?: AbortSignal): Promise<boolean> {
    logger.debug(`Validating proxy: ${proxy.server} (${proxy.username || 'no-auth'})`)

    // Check if aborted before starting
    if (abortSignal?.aborted) {
      logger.debug(
        `Proxy check aborted before validation: ${proxy.server} (${proxy.username || 'no-auth'})`
      )
      return false
    }

    let context: Awaited<ReturnType<typeof request.newContext>> | null = null

    try {
      const deviceKeys = Object.keys(devices)
      const randomKey = deviceKeys[Math.floor(Math.random() * deviceKeys.length)]
      const userAgent = devices[randomKey].userAgent

      context = await request.newContext({
        userAgent,
        proxy: {
          server: proxy.server,
          username: proxy.username,
          password: proxy.password,
        },
        ignoreHTTPSErrors: false, // Strict SSL check to avoid ERR_CERT_AUTHORITY_INVALID
      })

      // Check if aborted after context creation
      if (abortSignal?.aborted) {
        logger.debug(
          `Proxy check aborted during validation: ${proxy.server} (${proxy.username || 'no-auth'})`
        )
        return false
      }

      const response = await context.get(proxyConfig.validation.url, {
        timeout: proxyConfig.validation.timeout,
      })

      const isOk = response.ok()

      // Check if aborted after request (might be cancelled while waiting)
      if (abortSignal?.aborted) {
        logger.debug(
          `Proxy check completed but aborted: ${proxy.server} (${proxy.username || 'no-auth'})`
        )
        return false
      }

      if (isOk) {
        logger.info(`Proxy valid: ${proxy.server} (${proxy.username || 'no-auth'})`)
        return true
      } else {
        logger.debug(
          `Proxy validation failed (status ${response.status()}): ${proxy.server} (${proxy.username || 'no-auth'})`
        )
        return false
      }
    } catch (error) {
      logger.debug(
        `Proxy connection failed: ${proxy.server} (${proxy.username || 'no-auth'}) - ${error.message}`
      )
      return false
    } finally {
      // Always dispose context to prevent memory leaks
      if (context) {
        await context.dispose().catch(() => {})
      }
    }
  }

  private filterByScheme(proxies: ProxyConfig[]): ProxyConfig[] {
    const { only, except } = proxyConfig.filters

    return proxies.filter((proxy) => {
      // Extract scheme from server URL (e.g., "http://..." -> "http")
      // We assume server string starts with scheme
      const match = proxy.server.match(/^([a-z0-9]+):\/\//i)
      if (!match) return false // Invalid proxy format, skip or keep? Let's skip invalid ones.

      const scheme = match[1].toLowerCase()

      // Check ONLY list
      if (only.length > 0 && !only.includes(scheme)) {
        return false
      }

      // Check EXCEPT list
      if (except.length > 0 && except.includes(scheme)) {
        return false
      }

      return true
    })
  }

  private async filterBlacklisted(proxies: ProxyConfig[]): Promise<ProxyConfig[]> {
    const validProxies: ProxyConfig[] = []
    for (const proxy of proxies) {
      const key = `proxy_blacklist:${this.getProxyKey(proxy)}`
      if (!(await cache.has({ key }))) {
        validProxies.push(proxy)
      }
    }
    return validProxies
  }

  private async blacklistProxy(proxy: ProxyConfig) {
    const key = `proxy_blacklist:${this.getProxyKey(proxy)}`
    logger.info(`Blacklisting proxy: ${proxy.server} (${proxy.username || 'no-auth'})`)
    await cache.set({
      key,
      value: 'blacklisted',
      ttl: `${proxyConfig.rotation.blacklistDuration}m`,
    })
  }

  private async filterUsed(proxies: ProxyConfig[]): Promise<ProxyConfig[]> {
    const usedList = (await cache.get<string[]>({ key: 'proxy_rotation_used' })) || []
    const usedSet = new Set(usedList)

    return proxies.filter((p) => !usedSet.has(this.getProxyKey(p)))
  }

  private async markAsUsed(proxy: ProxyConfig) {
    const usedList = (await cache.get<string[]>({ key: 'proxy_rotation_used' })) || []
    usedList.push(this.getProxyKey(proxy))
    // Keep the used list for a long time, or until reset
    await cache.set({ key: 'proxy_rotation_used', value: usedList })
  }

  private async resetUsedProxies() {
    await cache.delete({ key: 'proxy_rotation_used' })
  }

  private getProxyKey(proxy: ProxyConfig): string {
    return `${proxy.server}|||${proxy.username || ''}`
  }
}
