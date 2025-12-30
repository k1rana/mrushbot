import { type BrowserContext, type Page } from 'playwright'

/**
 * Base interface untuk semua event services.
 * Event dideteksi via path - jika navigate ke path dan redirect ke home, event tidak aktif.
 */
export interface EventInterface {
  /** Event path slug (e.g., 'christmasCollection') - used to construct URL */
  readonly eventPath: string

  /**
   * Check apakah event aktif dengan navigate ke path.
   * Return false jika redirect ke home page.
   */
  isAvailable(page: Page): Promise<boolean>

  /**
   * Run main event automation flow.
   * Should handle all claimable rewards, tasks, etc.
   */
  run(browserContext: BrowserContext): Promise<void>

  /**
   * Optional: Prepare config before automation tasks run.
   * Called from event_service.prepareAll() before any tasks execute.
   */
  prepare?(username: string): Promise<void>
}
