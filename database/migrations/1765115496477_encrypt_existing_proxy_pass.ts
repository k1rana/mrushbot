import { BaseSchema } from '@adonisjs/lucid/schema'
import encryption from '@adonisjs/core/services/encryption'
import Proxy from '#models/proxy'

export default class extends BaseSchema {

  async up() {
    // Get all proxies with non-null passwords
    const proxies = await this.db.from(Proxy.table)
      .whereNotNull('password')
      .select('id', 'password')

    // Process in batches sequentially to avoid pool exhaustion
    const batchSize = 10
    for (let i = 0; i < proxies.length; i += batchSize) {
      const batch = proxies.slice(i, i + batchSize)

      await Promise.all(
        batch.map(async (proxy) => {
          try {
            // Try to decrypt first - if it fails, it's plain text
            encryption.decrypt(proxy.password)
            // Already encrypted, skip
          } catch {
            // Plain text, need to encrypt
            const encrypted = encryption.encrypt(proxy.password)
            await this.db.from(Proxy.table)
              .where('id', proxy.id)
              .update({ password: encrypted })
          }
        })
      )
    }
  }

  async down() {
    // Get all proxies with non-null passwords (do this before dropping constraint)
    const proxies = await this.db.from(Proxy.table)
      .whereNotNull('password')
      .select('id', 'password')

    // Process in batches sequentially to avoid pool exhaustion
    const batchSize = 10
    for (let i = 0; i < proxies.length; i += batchSize) {
      const batch = proxies.slice(i, i + batchSize)

      await Promise.all(
        batch.map(async (proxy) => {
          try {
            const decrypted = encryption.decrypt<string>(proxy.password)
            await this.db.from(Proxy.table)
              .where('id', proxy.id)
              .update({ password: decrypted })
          } catch {
            // Already plain text or invalid, skip
          }
        })
      )
    }
  }
}