# Project: MrushBot

## Overview
MrushBot is an automation tool built with **AdonisJS v6** and **Playwright**. It is designed to automate tasks on `mrush.net` (and potentially other targets). The bot operates via CLI commands that trigger specific automation services.

## Tech Stack
- **Framework:** AdonisJS v6 (TypeScript)
- **Automation:** Playwright (Chromium)
- **Language:** TypeScript
- **CLI:** AdonisJS Ace

## Architecture & Core Concepts

### 1. Command-Driven Execution
The entry point for all actions is the CLI. Commands are defined in `commands/` and inherit from `BaseCommand`.
- **Pattern:** Commands are responsible for gathering user input (credentials, options) and orchestrating services. They do *not* contain the automation logic itself.
- **Inter-Command Communication:** Commands can execute other commands (e.g., `DoArena` executes `AuthCheck` to verify credentials before proceeding).

### 2. Service-Based Logic
Automation logic is encapsulated in **Services** located in `app/services/`.
- **Separation of Concerns:**
    - `PlaywrightService`: Infrastructure layer. Manages the browser instance, contexts, and sessions. It is a singleton.
    - `AuthService`: Handles login and credential verification.
    - `ArenaService`, `LairService`, etc.: Feature-specific automation logic. They accept a `BrowserContext` and perform actions.

### 3. Dependency Injection
The project heavily uses AdonisJS's IoC container. Services are injected into commands using the `@inject()` decorator.

## Folder Structure

```
d:\Projects\mrushbot
├── app/
│   ├── services/           # Core business logic & automation scripts
│   │   ├── playwright_service.ts  # Manages Browser & Contexts
│   │   ├── arena_service.ts       # Arena automation logic
│   │   └── ...
├── commands/               # CLI Entry points
│   ├── auth/               # Authentication related commands
│   └── do/                 # Action commands (e.g., do:arena)
├── providers/              # Service Providers
│   └── playwright_provider.ts # Registers PlaywrightService
├── storage/                # Data storage
│   └── sessions/           # Browser session storage (cookies/state)
├── adonisrc.ts             # Framework configuration
└── package.json            # Dependencies & Scripts
```

## Key Components

### PlaywrightService (`app/services/playwright_service.ts`)
- **Role:** Manages the lifecycle of the Playwright browser and user contexts.
- **Key Methods:**
    - `getBrowser()`: Returns the singleton browser instance.
    - `getContext(server, username)`: Returns a `BrowserContext` for a specific user. It handles session persistence via `storage/sessions/${server}/${username}.json`.

### Automation Services (e.g., `ArenaService`)
- **Role:** Performs the actual automation on a page.
- **Pattern:**
    - Receives a `BrowserContext`.
    - Creates a new `Page`.
    - Navigates to the target URL.
    - Executes a loop (check for targets -> act -> wait).

## Development Workflow

### Adding a New Bot Action
1.  **Create a Service:** Create a new service in `app/services/` (e.g., `QuestService.ts`).
    - Implement a `run(context: BrowserContext)` method.
    - Add automation logic using Playwright APIs.
2.  **Create a Command:** Create a new command in `commands/do/` (e.g., `do_quest.ts`).
    - Inject `PlaywrightService` and your new `QuestService`.
    - In `run()`, validate auth, get the context, and call `questService.run(context)`.

### Running the Bot
- **Development:** `node ace <command_name>` (e.g., `node ace do:arena`)
- **Build:** `node ace build`
- **Production:** `node bin/server.js` (or specific command script)

## Crucial Files
- `adonisrc.ts`: Configures providers and commands.
- `app/services/playwright_service.ts`: The heart of the browser automation.
- `commands/auth/auth_check.ts`: The gatekeeper for ensuring valid sessions.

## Additional Commands
- Never use likely or assumptions, if your languange is not trained search on internet by documentation.
- Be honest, dont be agreeish.
- Avoid using `page.evaluate()` in Playwright whenever possible. Only use it when there's a honeypot or anti-bot mechanism that prevents normal selectors from working properly. Prefer using native Playwright selectors and methods (e.g., `locator()`, `click()`, `fill()`) as they are more reliable and maintainable.