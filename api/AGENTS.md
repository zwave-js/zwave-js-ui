# Backend (`api/`)

Rules for the TypeScript backend. The repo-wide rules in the root [`AGENTS.md`](../AGENTS.md) also apply.

## Layout

```text
api/
├── app.ts           # Express app, HTTP routes, Socket.IO wiring, auth
├── bin/www.ts       # entry point
├── config/          # app.ts (paths, env defaults), store.ts (settings types and defaults)
├── hass/            # Home Assistant MQTT discovery templates
├── routes/          # Express routers split out of app.ts
└── lib/
    ├── ZwaveClient.ts   # wraps the zwave-js driver; allowedApis = methods callable from UI/MQTT
    ├── Gateway.ts       # Z-Wave <-> MQTT gateway and HA discovery
    ├── MqttClient.ts    # MQTT connection
    ├── SocketManager.ts # Socket.IO server
    ├── SocketEvents.ts  # socket event names, shared with the frontend
    ├── jsonStore.ts     # JSON file storage in store/
    ├── logger.ts        # winston setup; module loggers
    ├── utils.ts         # shared backend helpers
    └── shared.ts        # code used by both backend and frontend
```

## Patterns

- **Imports:** static imports at the top of the file, with the `.ts` extension on relative paths (`import store from './config/store.ts'`). No `await import()`: Node loads every module at startup anyway, so it only adds complexity. The one exception is loading user plugins by path in `app.ts`.
- **Logging:** one module logger per file, `const logger = LogManager.module('Z-Wave')` (`import * as LogManager from './logger.ts'`). Log errors with enough context to debug them.
- **Helpers:** check `api/lib/utils.ts` (paths, hex/buffer, JSON, password hashing, ...) before writing a new one.
- **Async:** use `async`/`await`, not callbacks or raw promise chains.
- **Config:** settings come from `store/settings.json` via `api/config/store.ts`, and env vars via `api/config/app.ts`. Don't hardcode ports, paths or secrets.
- **Mock devices:** add new devices for `npm run fake-stick:fleet` as a new `.cjs` file in `mock-server/`. Node IDs must be unique across files: the mock server refuses duplicates. File prefixes only group files; they are not node IDs.

## Exposing driver features to the UI and MQTT

The UI calls the backend through Socket.IO `inboundEvents` (`api/lib/SocketEvents.ts`). For example, `ZWAVE_API` ends up in `ZwaveClient.callApi()`, which only runs methods listed in `allowedApis`.

To expose a new driver feature:

1. Add a method to `ZwaveClient`.
2. Add its name to `allowedApis`. That also exposes it on the MQTT API.
3. Run `npm run docs:generate` to refresh the MQTT API docs in `docs/guide/mqtt.md`.

New server → client events go in `socketEvents` in `SocketEvents.ts`. The frontend imports them through the `@server` alias.
