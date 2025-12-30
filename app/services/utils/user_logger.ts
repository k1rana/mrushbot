import logger from '@adonisjs/core/services/logger'
import { BrowserContext, Page } from 'playwright'

type LogContext = BrowserContext | Page | string

function getUsername(ctx: LogContext): string {
  if (typeof ctx === 'string') return ctx
  return ctx.__ctxUser ?? 'unknown'
}

/**
 * Logger wrapper that prefixes messages with username.
 */
export const userLogger = {
  info(ctx: LogContext, message: string) {
    logger.info(`[${getUsername(ctx)}] ${message}`)
  },
  warn(ctx: LogContext, message: string) {
    logger.warn(`[${getUsername(ctx)}] ${message}`)
  },
  error(ctx: LogContext, message: string) {
    logger.error(`[${getUsername(ctx)}] ${message}`)
  },
  debug(ctx: LogContext, message: string) {
    logger.debug(`[${getUsername(ctx)}] ${message}`)
  },
}
