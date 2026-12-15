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
npm run fake-stick     # mock Z-Wave controller on tcp://localhost:5555 (config: server_config.js)
npm run dev:server     # backend dev server on :8091 (nodemon, debugger on :7004)
npm run dev            # frontend dev server on :8092, proxies the API to :8091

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
3. For behaviour changes, check the change in the running app: start `fake-stick`, `dev:server` and `dev`, then open <http://localhost:8092>. `.github/workflows/test-application.yml` has a working `store/settings.json` for the mock stick.

## Commits and PRs

- Use [Conventional Commits](https://www.conventionalcommits.org/) for commits and PR titles: `type(scope): description`.
  - `feat(ui): add device configuration panel`
  - `fix(api): resolve connection timeout`
  - `docs: update installation instructions`
  - `chore(deps): bump zwave-js to 15.x.y`
- Make small, focused commits, one logical change each, not one big commit at the end.
- PR descriptions say what changed and why, and reference issues (`Fixes #1234`).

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

## Testing

- Vitest, `environment: 'node'`, no globals: import `describe`, `it`, `expect`, `vi` from `vitest` in every test file.
- Backend tests: `test/lib/**/*.test.ts`. Frontend tests: next to the module, `src/**/*.test.{js,ts}`.
- The existing suite uses chai-style asserts (`expect(x).to.equal(y)`). Jest-style (`toBe`, `toEqual`) also works and is preferred for new tests.
- Mock Z-Wave and MQTT. Test both the success and the error path.

## Keep these instructions current

When a change makes something here wrong (a command, a path, a pattern), update this file or the folder's `AGENTS.md` in the same PR.
