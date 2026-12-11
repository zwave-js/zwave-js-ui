# Socket.IO API

Z-Wave JS UI uses [Socket.IO](https://socket.io/) for real-time communication between the server and clients. External clients (scripts, integrations, dashboards) can connect to the same Socket.IO endpoint used by the web UI to receive live events such as node updates, value changes, and controller status.

## Connecting

```js
import { io } from "socket.io-client";

const socket = io("http://localhost:8091", {
  path: "/socket.io",
  // if authentication is enabled:
  auth: { token: "your-jwt-token" },
});
```

The JWT token is obtained by calling `POST /api/authenticate` with valid credentials.

## Channel subscriptions

Events are organized into **channels**. Clients must subscribe to channels to receive events &mdash; unsubscribed clients receive nothing (except per-socket responses like `INIT` and API callbacks).

### Subscribing

Send a `SUBSCRIBE` event with an array of channel names:

```js
socket.emit("SUBSCRIBE", { channels: ["nodes", "values"] });
```

Use the acknowledgement callback to get the current set of active subscriptions:

```js
socket.emit("SUBSCRIBE", { channels: ["nodes", "values"] }, (data) => {
  console.log("Subscribed to:", data.channels);
  // e.g. ['nodes', 'values']
});
```

Subscriptions are **additive** &mdash; calling `SUBSCRIBE` again adds to existing subscriptions rather than replacing them:

```js
// Already subscribed to ['nodes', 'values']
socket.emit("SUBSCRIBE", { channels: ["statistics"] });
// Now subscribed to ['nodes', 'values', 'statistics']
```

### Unsubscribing

Send an `UNSUBSCRIBE` event to remove specific channels:

```js
socket.emit("UNSUBSCRIBE", { channels: ["statistics"] });
```

The acknowledgement callback returns the updated subscription list.

### Subscribe to all channels

Use the special keyword `all` to subscribe to every available channel:

```js
socket.emit("SUBSCRIBE", { channels: ["all"] });
```

## Available channels

| Channel | Events | Description |
| --- | --- | --- |
| `controller` | `CONTROLLER_CMD`, `CONNECTED`, `INFO` | Controller status, connection state, app info |
| `nodes` | `NODE_FOUND`, `NODE_ADDED`, `NODE_REMOVED`, `NODE_UPDATED`, `NODES_RELOAD`, `NODE_EVENT`, `GRANT_SECURITY_CLASSES`, `VALIDATE_DSK`, `INCLUSION_ABORTED` | Node lifecycle, inclusion/exclusion, security negotiation. `NODES_RELOAD` means the whole list changed (e.g. driver restart): load it again |
| `values` | `VALUE_UPDATED`, `VALUE_REMOVED`, `METADATA_UPDATED` | Value changes (sensors, switches, battery, etc.) |
| `statistics` | `STATISTICS` | Node and driver communication statistics |
| `firmware` | `OTW_FIRMWARE_UPDATE` | Over-the-wire firmware update progress |
| `debug` | `DEBUG` | Debug log stream (high volume) |
| `znifferFrames` | `ZNIFFER_FRAME` | Z-Wave RF frame capture (very high volume) |
| `znifferState` | `ZNIFFER_STATE` | Zniffer state changes (low volume) |
| `rebuild` | `REBUILD_ROUTES_PROGRESS` | Network route rebuild progress |
| `diagnostics` | `HEALTH_CHECK_PROGRESS`, `LINK_RELIABILITY` | Node health check and link reliability test progress |

### Events not requiring subscriptions

These events are always delivered directly to the requesting socket and do not require channel subscriptions:

| Event | Description |
| --- | --- |
| `INIT` | **Deprecated.** Full state pushed after a driver restart, only to sockets that requested state with `INITED`. Use `NODES_RELOAD` and [`GET /api/nodes`](#loading-the-node-list) instead. |
| `API_RETURN` | Response to a `ZWAVE_API` call (delivered via callback) |

## Loading the node list

`GET /api/nodes` returns the node list as [NDJSON](https://github.com/ndjson/ndjson-spec), one JSON object per line, sent as it is produced:

```json
{"type":"meta","total":42,"info":{...},"cntStatus":"...","error":null,"inclusionState":0,"debugCaptureActive":false}
{"type":"node","node":{"id":1,...}}
{"type":"node","node":{"id":2,...}}
{"type":"end"}
```

Each node is a **summary**: everything but its detail fields, `values`, `deviceConfig`, `hassDevices`, `eventsQueue`, `bgRSSIPoints`, `groups`, `schedule`, `userCodes` and `accessControl`. Add `?full=1` (or `?full=true`) to get whole nodes instead.

Send `Accept: application/x-ndjson`: without it the request can be answered with the UI page. The `meta` line comes first (its `error` is the controller error, not a failed load) and `total` is the most nodes to expect (a node removed while the list streams is left out): the `end` line, not the count, tells the list is complete. The controller comes first, virtual nodes last. If authentication is enabled, send the JWT in the `Authorization: Bearer <token>` header.

The response is NDJSON only when its `Content-Type` is `application/x-ndjson`. Errors found before the first line (auth, rate limit, server error) come back as a JSON body instead, with HTTP status 200, like `{"success":false,"message":"...","code":3}`. An error after the first line closes the connection without the `end` line, so a response without `end` was cut short: load it again.

Subscribe to the channels you need **before** requesting the list, so no change is missed while it downloads. Node events can arrive before the node's line: apply them again after it.

### Node detail

Load the detail fields of the nodes you need with the `getNodesDetail` API:

```js
const { result } = await socket.emitWithAck("ZWAVE_API", {
  api: "getNodesDetail",
  args: [[2, 5]],
});
// [{ id: 2, values: {...}, groups: [...], ... }, { id: 5, ... }]
```

Unknown ids are left out of the result. `NODE_UPDATED` events that carry a whole node send its summary with `detailStale: true`: load the detail again if you keep it. `NODE_FOUND` and `NODE_ADDED` carry summaries too; from `NODE_REMOVED` rely only on `id`. Partial `NODE_UPDATED` events (second argument `true`) can carry detail fields: ignore them for nodes whose detail you don't keep. Value and node events change the detail you loaded; drop the ones that arrive while a `getNodesDetail` call is running, its reply already holds them.

The `INITED` socket event, which returns the full state with whole nodes through its acknowledgement callback, still works but is **deprecated**: on large networks its single large message can take longer than the Socket.IO transport upgrade allows on slow links. A socket that sent `INITED` keeps getting whole nodes, with no `detailStale`, in `NODE_FOUND`, `NODE_ADDED`, `NODE_REMOVED` and `NODE_UPDATED`, as before.

## Example: minimal external client

A script that only needs to track node changes:

```js
import { io } from "socket.io-client";

const socket = io("http://localhost:8091");

async function loadNodes() {
  const res = await fetch("http://localhost:8091/api/nodes", {
    headers: { Accept: "application/x-ndjson" },
  });
  if (!res.headers.get("Content-Type")?.startsWith("application/x-ndjson")) {
    throw new Error((await res.json()).message);
  }
  const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
  if (lines.at(-1)?.type !== "end") throw new Error("Node list cut short");
  const nodes = lines.filter((l) => l.type === "node").map((l) => l.node);
  console.log("Initial nodes:", nodes.length);
}

socket.on("connect", async () => {
  // Subscribe only to what we need, then load the list
  await socket.emitWithAck("SUBSCRIBE", { channels: ["nodes"] });
  await loadNodes();
});

socket.on("NODES_RELOAD", loadNodes);

socket.on("NODE_UPDATED", (node) => {
  console.log(`Node ${node.id} updated: ${node.name} (${node.status})`);
});

socket.on("NODE_ADDED", (node) => {
  console.log(`Node added: ${node.id}`);
});

socket.on("NODE_REMOVED", (node) => {
  console.log(`Node removed: ${node.id}`);
});
```

This client will **not** receive `VALUE_UPDATED`, `STATISTICS`, `DEBUG`, `ZNIFFER_FRAME`, or any other events outside the `nodes` channel.

## Calling Z-Wave APIs

You can call Z-Wave APIs through the socket:

```js
socket.emit("ZWAVE_API", { api: "setNodeName", args: [2, "Living Room"] }, (result) => {
  console.log(result.success ? "Name updated" : result.message);
});
```

The callback receives the result directly &mdash; no subscription is needed for API responses.

## Recommended subscriptions by use case

| Use case | Channels |
| --- | --- |
| Home automation sync (node names, status) | `nodes` |
| Full node monitoring (names, values, battery) | `nodes`, `values` |
| Dashboard (all live data) | `controller`, `nodes`, `values`, `statistics` |
| Debugging | `debug` |
| RF analysis | `znifferFrames`, `znifferState` |
| Everything (same as the web UI) | `all` |
