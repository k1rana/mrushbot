import { inject } from "@adonisjs/core";
import AuthService from "./auth_service.js";
import Account from "#models/account";
import { DateTime } from 'luxon';

@inject()
export default class AccountService {
    constructor(
        private readonly authService: AuthService
    ) {
    }

    async add(username: string, password: string, check: boolean = false): Promise<Account> {
        if (check) {
            const isValid = await this.authService.checkCredentials(username, password);

            if (!isValid) {
                throw new Error("Invalid credentials");
            }
        }

        const account = await Account.create({ username, password });
        account.refresh();

        return account;
    }

    async list(): Promise<Account[]> {
        return Account.query().whereNull('deleted_at').orderBy("created_at", "desc");
    }

    async delete(ids: string[]): Promise<void> {
        await Account.query().whereIn('id', ids).update({
            deletedAt: DateTime.now()
        })
    }
}