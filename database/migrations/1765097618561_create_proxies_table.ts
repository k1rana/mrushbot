import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'proxies'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')

      table.string('host').notNullable() // Proxy host (e.g., "proxy.example.com")
      table.integer('port').notNullable() // Proxy port (e.g., 8080)
      table.string('username').nullable() // Optional username for authentication
      table.string('password').nullable() // Optional password for authentication
      table.string('scheme').notNullable().defaultTo('http') // http, https, socks5, etc.
      table.boolean('is_active').notNullable().defaultTo(true) // Enable/disable proxy

      table.timestamp('created_at')
      table.timestamp('updated_at')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
