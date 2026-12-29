# NOVA browser client

Use Node 24.24.0 and npm 11. Run the following from `frontend`:

```shell
npm ci
npm start
```

Open `http://localhost:4200`. The Angular dev server proxies `/api/**` and WebSocket upgrades to `http://localhost:8080`. Start the real backend separately, allowing the browser origin and using that origin for recovery links. This app uses hash routes, including `/#/verify?token=…` and `/#/reset?token=…`.

```shell
npm run build
npm test -- --watch=false
npx playwright install chromium
npm run e2e
```

The production build emits `dist/frontend/browser`. Serve those files at `/` alongside the same-origin API. Playwright targets `BASE_URL` (default `http://localhost:4200`) and accepts `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` or `CHROME_PATH` for an existing browser. In PowerShell, set `$env:BASE_URL = 'http://localhost:4200'` before running. The journeys register unique accounts, create persistent records, and may invoke a paid provider when AI is enabled. Run against a disposable environment with optional email verification. They use no API mocks.

## Working in NOVA

- Press **Ctrl/⌘ K** to search pages, actions and records, **N** to add a task, or **Esc** to close a dialog. In Tasks, review a quick entry such as `Review launch tomorrow high priority #product` before saving.
- Select a project’s **Details & files** or open an existing task to manage related records, comments and uploads. Select a project name to expand its tasks. Edit status to archive, or drag between Kanban columns.
- Calendar dates and reports use the account time zone. Weeks begin on Monday. Tasks are counted by their persisted completion timestamp, and work minutes by the session start. The focus timer runs across internal navigation; reloading or closing the tab discards an unfinished session.
- AI prompts opened from a note contain an editable excerpt of up to 3,000 characters. Sending requires a configured provider. Task proposals stay inert until confirmed. The browser never stores an API key, provider credential or session token.

## Architecture

`src/app/core` holds the [typed contract](../docs/api/README.md), session guard, HTTP services, streaming decoder and derived projections. `layout` owns the authenticated workspace, navigation, command palette and deferred record editor. `features` contains lazy standalone routes; `shared` holds reusable controls. SCSS tokens, layout primitives, focus states and responsive behavior are in `src/styles.scss`. Icons and variable fonts are bundled locally.

The shell requests collections on demand, follows 100-item API pages and derives counts from complete results. Failed reads have an explicit retry state. This makes totals accurate for the returned data but uses memory proportional to loaded collections; large workspaces would benefit from server-side aggregates. WebSocket messages invalidate notifications, not other users' or devices' whole workspaces. The server enforces ownership and validates writes. The browser does not provide a sharing or administrator role editor.
