# AGENTS.md

Instructions for AI coding agents (Claude Code, Codex, GitHub Copilot, and any tool that reads [AGENTS.md](https://agents.md)). This file is the single source of truth: `CLAUDE.md` only imports it.

Z-Wave JS UI is a Z-Wave control panel and MQTT gateway built on the [zwave-js](https://github.com/zwave-js/zwave-js) driver. Backend: Node.js + TypeScript + Express + Socket.IO. Frontend: Vue 3 + Vuetify 3 + Pinia + Vite.

## Folder-specific rules

Two folders have their own `AGENTS.md`. Read it before editing files there, even if your tool did not load it for you:

- `api/**` (backend) → [`api/AGENTS.md`](api/AGENTS.md)
- `src/**` (frontend) → [`src/AGENTS.md`](src/AGENTS.md)

## Setup and commands

Node.js version: see `.nvmrc` (`engines.node` in `package.json` is the minimum).

```bash
npm ci                 # install dependencies
npm run fake-stick       # mock Z-Wave controller on tcp://localhost:5555, single node (mock-server/002-window-covering-pinned.cjs)
npm run fake-stick:fleet # same, with the demo fleet (every .cjs in mock-server/); use it for UI work and screenshots
npm run dev:settings   # write store/settings.json for the mock stick (--mqtt keeps MQTT on, --force overwrites)
npm run dev:server     # backend dev server on :8091 (nodemon, debugger on :7004)
npm run dev            # frontend dev server on :8092, proxies the API to :8091 (needs build:server once, see below)

npm run lint-fix       # eslint --fix + markdownlint --fix
npm run lint           # eslint + markdownlint
npm run test           # all tests (Vitest)
npm run test:server    # backend tests only (test/lib)
npm run test:ui        # frontend tests only (src/)
npm run coverage       # tests with v8 coverage

npm run build          # build:ui (vite → dist/) + build:server (tsc → server/)
npm run bundle         # esbuild production bundle (esbuild.js)
npm run docs           # serve the Docsify docs on :3000
```

Never commit build output or runtime data: `dist/`, `server/`, `build/`, `store/`.

## Before every commit

1. `npm run lint-fix`, then `npm run lint`. Both must pass.
2. `npm run test`. All tests must pass.
3. For behaviour changes, check the change in the running app: run `dev:settings` and `build:server` once (the frontend's `@server/...` imports resolve to the compiled `server/` folder), start `fake-stick`, `dev:server` and `dev`, then open <http://localhost:8092>.

## Commits and PRs

Follow [`AI_POLICY.md`](AI_POLICY.md): a human must review and be able to explain every change, and agents never post comments or open PRs on their own.

- Before working on an issue, search open and recently closed PRs for the same fix (`gh pr list --state all --search "<issue number> OR <key terms>"`). If one exists, stop and report it instead of opening a duplicate.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for commits and PR titles: `type(scope): description`.
  - `feat(ui): add device configuration panel`
  - `fix(api): resolve connection timeout`
  - `docs: update installation instructions`
  - `feat: bump zwave-js@15.34.1`
- Make small, focused commits, one logical change each, not one big commit at the end.
- PR descriptions say what changed and why, and reference issues (`Fixes #1234`).
- PRs that change the UI (`src/**`) include screenshots in the description: before and after for visual changes, a GIF for interactions (dialogs, drag and drop, multi-step flows). Capture them from the running app with `npm run fake-stick:fleet`, so the UI shows realistic devices (see "Before every commit"). If you can't upload images, say so in the PR and list the screens to capture, so a maintainer can add them.
- Don't edit `CHANGELOG.md`. It is generated from commit messages at release time.

## Code quality

- **Don't repeat code.** Search for an existing helper before writing a new one (`api/lib/utils.ts`, `src/lib/utils.js`, `api/lib/shared.ts`). Extract repeated logic into a helper.
- Keep code small and readable: clear names, one job per function, comments only when the why isn't obvious.
- Match the style of the code around you.
- Keep `zwave-js` pinned to an exact version in `package.json` (no `^` or `~`), and review the matching `package-lock.json` change whenever it moves.

## Documentation

User-facing changes ship with their docs in the same PR. Docs live in `docs/` (Docsify).

- New or changed env vars → `docs/guide/env-vars.md`
- Socket API changes → `docs/guide/socket-api.md`
- MQTT API section of `docs/guide/mqtt.md` → regenerate with `npm run docs:generate`, don't edit it by hand
- Screenshots in `docs/_images/` → regenerate with `.claude/skills/refresh-docs-screenshots/SKILL.md` (Claude Code runs it as a skill; other agents can follow the same steps)

## Testing

- Vitest, `environment: 'node'`, no globals: import `describe`, `it`, `expect`, `vi` from `vitest` in every test file.
- Backend tests: `test/lib/**/*.test.ts`. Frontend tests: next to the module, `src/**/*.test.{js,ts}`.
- Both assertion styles are in use: chai-style (`expect(x).to.equal(y)`) and jest-style (`toBe`, `toEqual`). Prefer jest-style in new tests.
- Mock Z-Wave and MQTT. Test both the success and the error path.

## Answering issues and discussions

Before proposing any fix or answer, decide which repository the problem belongs to:

- **zwave-js-ui** (this repo): the UI, the MQTT gateway, Home Assistant discovery, settings, the Socket.IO/HTTP API, and how we call the driver.
- **zwave-js** ([the driver](https://github.com/zwave-js/zwave-js)): Command Class behaviour, interviews, wakeup/sleep handling, routing and network health, device config files, firmware updates, the serial protocol.

Say which repo it belongs to and why. Don't jump straight to a fix in this repo.

If the question or bug is driver-related:

1. Check the answer against the driver source (`node_modules/zwave-js`, `node_modules/@zwave-js/*`, or the zwave-js repo) and the [driver docs](https://zwave-js.github.io/zwave-js/). Never answer driver behaviour from memory.
2. Keep the reply short: only the facts from the logs and the source that support it, no long explanation of driver internals.
3. Mention @AlCalzone (driver maintainer) to confirm.
4. Suggest moving the issue or discussion to the zwave-js repository when it belongs there.

For rare device or platform edge cases, prefer giving the user a workaround over adding code here.

## Keep these instructions current

When a change makes something here wrong (a command, a path, a pattern), update this file or the folder's `AGENTS.md` in the same PR.
