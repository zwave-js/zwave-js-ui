---
name: refresh-docs-screenshots
description: Regenerate the PNG screenshots under `docs/_images/` by driving the Z-Wave JS UI in headless Chromium (Playwright) against a throwaway, seeded instance. Use when asked to refresh, update or regenerate docs screenshots or doc images, to add a new docs screenshot, or when /refresh-docs-screenshots is invoked.
---

# Refresh docs screenshots

`capture.mjs` does everything in one run:

1. Starts a mock controller and the backend on free ports, with a temporary `STORE_DIR`. Your `store/` and any app already running are not touched.
2. Seeds it from `seed/` (see [Seed data](#seed-data)), with the settings from `test/fixtures/mock-stick-settings.json` minus the dialogs, MQTT, backups and auth.
3. Opens each `manifest.json` entry in Chromium, runs its `preActions` and writes the PNG to `docs/_images/`.
4. Stops the processes and deletes the temporary store.

## Run it

```bash
npm run build                                                  # the backend serves dist/
( cd .claude/skills/refresh-docs-screenshots && npm run setup ) # once: Playwright + Chromium (~150 MB)
( cd .claude/skills/refresh-docs-screenshots && node capture.mjs )
```

Options (`node capture.mjs --help`):

- `--only=control_panel_dark,scenes`: only these entries (filename without `.png`)
- `--serve`: start the seeded app and keep it running, to try selectors for a new entry. It prints the URL.

Each image prints `ok` or `error` with the failing preAction, and the exit code is 2 if any failed. If the app doesn't start or an image fails, the run prints `Logs kept in <folder>`, with `mock-server.log`, `backend.log` and a `<name>.fail.png` of the page for each failed image.

Afterwards, look at every changed image (`git status docs/_images`) before you commit. Check that each one shows what the docs page around it describes.

## Manifest entries

Every shot uses the dark theme and the manifest's top-level `viewport`.

```jsonc
{
	"filename": "control_panel_dark.png",
	"route": "/control-panel", // the app uses hash routes: /#/control-panel
	"clip": ".v-overlay--active.v-dialog .v-card", // optional, see below
	"preActions": [{ "wait": "table tbody tr:not(.v-data-table-rows-no-data)" }],
}
```

`preActions`, run in order:

- `{ "wait": "<css>" }`: wait up to 10 s for the element to be visible
- `{ "click": "<css>" }`: click it
- `{ "settle": 800 }`: wait this many ms
- `{ "exec": "<js>" }`: run JavaScript in the page, see the helpers below

`clip` takes a selector (the element's box) or `{ "selector": "<css>", "padding": 10 }` (the box plus padding, for badges that stick out).

Helpers available to `exec`:

- `__store()`: the Pinia `base` store, e.g. `__store().appInfo.newConfigVersion = '1.99.0'` to show the config-update badge.
- `__findComponent(match)`: the first mounted component whose instance matches, e.g. a dialog: `__findComponent((c) => typeof c?.checkHealth === 'function')`. Some instances are `null`, so use `?.`.
- `__openNode(id)`: opens a node's panel on the mesh, the same way a click on it does. Canvas clicks don't work here: the graph layout is different on every run. The mesh entries open node 4, the lock behind repeater node 2, so the route health check has a real route to show.
- `__writeDebugLog(__seed.debugLog)`: logs the lines from `seed/debug-log.json` through the backend's own loggers (with the driver function API), so the Debug page renders them like real logs.
- `__seed.devices`: the devices from `seed/gateway.json`. The driver only lists devices it interviewed, so the Settings entries set `__store().devices = __seed.devices` before they open the gateway values.
- `__showRouteHealth(__seed.routeHealth)`: fills the open health check dialog with the finished Route check from `seed/route-health.json`. Fake nodes can't run a health check.

Toasts are hidden with CSS on every page, so they never show in a shot.

## Seed data

- `seed/fakeNodes.seed.json`: the nodes. Each one needs `id` and the fields the UI shows. Mesh edges come from `statistics.lwr` / `statistics.nlwr`.
- `seed/mock-server/001-stub.cjs`: the mock controller. It has no nodes, so there is nothing to interview and the driver is ready in a few seconds.
- `seed/scenes.json`: scenes for `/scenes`. Use node IDs that exist in the fake nodes.
- `seed/gateway.json`: `devices` for the page and `values` for the settings. Device IDs are `<manufacturerId>-<productId>-<productType>`, as on the fake nodes.
- `seed/debug-log.json`: example log lines for the Debug page. `{ module, level, message }` goes to that app logger (`Z-Wave`, `Gateway`…); `{ node, direction, message }` goes to the driver's controller log.
- `seed/route-health.json`: the health check dialog state, with the fields `checkHealth()` in `DialogHealthCheck.vue` sets.

## Problems

- **Empty table or no nodes:** the shot ran before the fake nodes loaded. Wait for `table tbody tr:not(.v-data-table-rows-no-data)`, not `table tbody tr`: the "No data available" row matches the plain selector too.
- **Blank Debug page:** it only shows log lines that arrive after the page opens, so the `debug` entry logs them with `__writeDebugLog` once the page is up.
- **`dist/ is missing`:** run `npm run build`. `build:ui` alone fails without the compiled `server/` folder.
- **A dialog shows the page behind it:** wait for `.v-overlay--active` after the click.

## Out of scope

- The GIFs and MP4s in `docs/_images/`: they are recorded by hand.
- `Home_Assistant_sketch.png`: it's a drawing.
- Images no docs page uses (`troubleshoot_*.png`, `hass_devices.png`): ask before refreshing them.
