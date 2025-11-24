import env from "#start/env";

export default {
    headless: env.get('PLAYWRIGHT_HEADLESS') ?? true
}