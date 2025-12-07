import { BaseSchema } from '@adonisjs/lucid/schema'
import encryption from '@adonisjs/core/services/encryption'
import Database from '@adonisjs/lucid/services/db'
import Proxy from '#models/proxy'

export default class extends BaseSchema {

  async up() {
    // Add unique constraint on host + port + scheme + username
    this.schema.alterTable(Proxy.table, (table) => {
      table.unique(['host', 'port', 'scheme', 'username'])
    })

    // Get all proxies with non-null passwords
    const proxies = await Database.from(Proxy.table)
      .whereNotNull('password')
      .select('id', 'password')

    // Process in batches with concurrency
    const batchSize = 50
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
            await Database.from(Proxy.table)
              .where('id', proxy.id)
              .update({ password: encrypted })
          }
        })
      )
    }
  }

  async down() {
    // Remove unique constraint
    this.schema.alterTable(Proxy.table, (table) => {
      table.dropUnique(['host', 'port', 'scheme', 'username'])
    })

    // Get all proxies with non-null passwords
    const proxies = await Database.from(Proxy.table)
      .whereNotNull('password')
      .select('id', 'password')

    // Process in batches with concurrency
    const batchSize = 50
    for (let i = 0; i < proxies.length; i += batchSize) {
      const batch = proxies.slice(i, i + batchSize)

      await Promise.all(
        batch.map(async (proxy) => {
          try {
            const decrypted = encryption.decrypt<string>(proxy.password)
            await Database.from(Proxy.table)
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