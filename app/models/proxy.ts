import { DateTime } from 'luxon'
import { BaseModel, column, computed } from '@adonisjs/lucid/orm'
import encryption from '@adonisjs/core/services/encryption'

export default class Proxy extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare host: string

  @column()
  declare port: number

  @column()
  declare username?: string

  @column({
    serializeAs: null,
    prepare: (value: string) => encryption.encrypt(value),
    consume: (value: string) => encryption.decrypt<string>(value)
  })
  declare password?: string

  @column()
  declare scheme: string

  @column()
  declare isActive: boolean

  @computed()
  get server(): string {
    const port = this.port ? `:${this.port}` : ''
    const auth = this.username ? `${encodeURIComponent(this.username)}:${encodeURIComponent(this.password || '')}@` : ''
    return `${this.scheme}://${auth}${this.host}${port}`
  }

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}