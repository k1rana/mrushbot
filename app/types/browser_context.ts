import 'playwright'

declare module 'playwright' {
  interface BrowserContext {
    __ctxUser?: string
  }
  interface Page {
    __ctxUser?: string
  }
}
