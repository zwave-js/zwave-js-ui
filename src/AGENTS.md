# Frontend (`src/`)

Rules for the Vue 3 + Vuetify 3 frontend. The repo-wide rules in the root [`AGENTS.md`](../AGENTS.md) also apply.

## Layout

```text
src/
├── App.vue          # app shell: socket, confirm(), apiRequest(), snackbars, global features
├── main.js          # entry point
├── views/           # pages (ControlPanel, Settings, SmartStart, Store, Zniffer, ...)
├── components/      # Confirm.vue, dialogs/, custom/, nodes-table/
├── mixins/          # InstancesMixin.js: this.app, socket channel subscriptions
├── stores/base.js   # Pinia store
├── apis/ConfigApis.js # HTTP config endpoints
├── modules/         # plain JS logic (NodeCollection, Settings, ...) with tests
└── lib/             # utils.js, logger.js, ...
```

## Patterns

- **Vue 3 Options API.** Every component uses `export default { ... }`; there is no `<script setup>`. Keep it that way.
- **Vuetify 3** components and props only (no Vuetify 2 names). If a Vuetify MCP server is available, check component APIs there before using them.
- **Pinia** for state (`useBaseStore` in `src/stores/base.js`) through `mapState` / `mapActions`. No Vuex, no `$root.$emit` / `$root.$on` event bus.
- **Reach `App.vue` through `InstancesMixin`:** `this.app.apiRequest(apiName, args)` calls a backend `ZwaveClient` API over Socket.IO, `this.app.confirm(...)` opens a dialog, `this.showSnackbar(text, level)` shows a toast.
- **Global features go in `App.vue`** (notifications, session handling, persistent indicators), not in a page like `ControlPanel.vue`, so they work on every page.
- **Lazy loading:** load heavy components with `defineAsyncComponent(() => import('./X.vue'))` and heavy libraries with `await import('lib')` when they are needed only sometimes.
- **Shared code with the backend:** import from `@server/...` (for example `import { socketEvents } from '@server/lib/SocketEvents'`). The alias points to the compiled `server/` folder, so run `npm run build:server` first if it is missing or stale.

## Use `app.confirm` for forms, not new dialog components

`app.confirm(title, text, level, options)` renders inputs and resolves with an object keyed by each input's `key`, or `{}` when cancelled. Use it for simple forms instead of creating a dialog component. Only write a dedicated dialog for complex flows (QR scanning, multi-step wizards); look at `components/dialogs/` first.

```js
const result = await this.app.confirm('New entry', '', 'info', {
	confirmText: 'Add',
	width: 500,
	inputs: [
		{ type: 'text', label: 'Name', key: 'name', required: true, hint: 'The node name' },
		{
			type: 'list',
			label: 'Nodes',
			key: 'nodeIds',
			multiple: true,
			items: this.physicalNodes.map((n) => ({ title: n.name || `Node ${n.id}`, value: n.id })),
			rules: [(v) => v?.length > 0 || 'Select at least one node'],
		},
	],
})
if (Object.keys(result).length === 0) return // cancelled
```

Input types (see `components/Confirm.vue`): `text`, `number`, `boolean` (switch), `checkbox`, `list` (select/autocomplete/combobox, `multiple: true` allowed), `array`, `file`, `code`, `button`. Common options: `key`, `label`, `required`, `default`, `hint`, `rules`, `disabled`, `items` (`{ title, value }`).

## Tests

Frontend tests sit next to the code as `src/**/*.test.{js,ts}` and run in a Node environment (no DOM, no Vue plugin). Keep logic you want to test in plain modules (`src/modules/`, `src/lib/`). Run them with `npm run test:ui`.
