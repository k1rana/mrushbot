import TaskService from "#services/task_service"
import { BrowserContext } from 'playwright'
import BaseDoCommand from '#concerns/base_do_command'

export default class DoTask extends BaseDoCommand {
    static commandName = 'do:task'
    static description = 'Claim all claimable story and daily task rewards'

    protected getRequiredServices() {
        return [TaskService]
    }

    protected async executeAutomation(context: BrowserContext, taskService: TaskService) {
        await taskService.run(context)
    }
}