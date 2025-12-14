import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'scheduled_event_accounts'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')

      table
        .string('account_id')
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
      table.string('event_name').notNullable() // e.g., 'invasion', 'toh', 'toc'
      table.boolean('enabled').notNullable().defaultTo(true)

      table.timestamp('created_at')
      table.timestamp('updated_at')

      // Unique constraint: one record per account per event
      table.unique(['account_id', 'event_name'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
