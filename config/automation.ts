import env from '#start/env'

const automationConfig = {
    /**
     * Number of concurrent threads for running automation
     * Set to 1 for sequential execution
     * Default: 3
     */
    threads: env.get('AUTOMATION_THREADS', 3),
}

export default automationConfig
