// Pure view logic for the mesh: node colors, route segments, the lines a map
// draws and mesh-health flags. No DOM, Vue or Leaflet here, so it is shared by
// the graph and the floorplan map and tested in Node.
//
// Nodes are the store's node objects (ZUINode).

import {
	ProtocolDataRate,
	RssiError,
	isRssiError,
	protocolDataRateToString,
	rssiToString,
} from '@zwave-js/core'

export const CONTROLLER_COLOR = '#7e57c2'
export const DEAD_COLOR = '#8b0000'
export const UNKNOWN_COLOR = '#666666'
export const NEIGHBOR_COLOR = '#888888'

// index = hop count
const HOP_COLORS = [null, '#00BCD4', '#2DCC70', '#F1C40F', '#E77E23', '#4a148c']

const RATE_COLORS = {
	[ProtocolDataRate.ZWave_9k6]: '#8b0000',
	[ProtocolDataRate.ZWave_40k]: '#F1C40F',
	[ProtocolDataRate.ZWave_100k]: '#2DCC70',
	[ProtocolDataRate.LongRange_100k]: '#3F51B5',
}

/** Node color for a route of `hops` hops (1 = direct); 5 and more share one */
export function hopColor(hops) {
	return HOP_COLORS[Math.min(hops, 5)]
}

/** Route line color for a data rate */
export function rateColor(rate) {
	return RATE_COLORS[rate] ?? UNKNOWN_COLOR
}

/** [label, color] for each route data rate */
export const RATE_LEGEND = [
	ProtocolDataRate.ZWave_9k6,
	ProtocolDataRate.ZWave_40k,
	ProtocolDataRate.ZWave_100k,
	ProtocolDataRate.LongRange_100k,
].map((rate) => [protocolDataRateToString(rate), RATE_COLORS[rate]])

export const HOP_LEGEND = [
	['Controller', CONTROLLER_COLOR],
	['1 hop', HOP_COLORS[1]],
	['2 hops', HOP_COLORS[2]],
	['3 hops', HOP_COLORS[3]],
	['4 hops', HOP_COLORS[4]],
	['5+ hops', HOP_COLORS[5]],
	['Dead / failed', DEAD_COLOR],
	['Unknown', UNKNOWN_COLOR],
]

// Mesh-health thresholds, first guesses to be tuned on a real mesh
export const HEALTH = {
	// dBm: a route hop at or below this is weak
	weakRssi: -85,
	// dBm: at or below this (or no signal) it is very weak
	veryWeakRssi: -95,
	// a node with fewer neighbors than this has little to route through
	fewNeighbors: 2,
}
export const HEALTH_COLORS = { warn: '#ff9800', bad: '#e53935' }
// text on a health-colored chip: black reads on both (about 10:1 on amber, 5:1 on red)
export const HEALTH_CHIP_TEXT = '#000000'

// battery tags turn amber / red at or below these percentages
export const BATTERY_LOW = { warn: 30, bad: 10 }

/**
 * How the floorplan map draws each kind of line, as Leaflet path options.
 * Route lines take their color from rateColor. The legend draws its
 * samples from the same table.
 */
export const LINE_STYLES = {
	main: { weight: 4, opacity: 0.85 },
	backup: { weight: 1.5, dashArray: '5 5', opacity: 0.85 },
	// a backup route standing in for a missing main route: as thick as a
	// route, dashed like a backup route
	backupOnly: { weight: 4, dashArray: '10 8', opacity: 0.85 },
	neighbor: { color: NEIGHBOR_COLOR, weight: 1, opacity: 0.45 },
	// the problem red, not the dead-node one: that dark red vanishes on a
	// dark picture or theme
	failed: { color: HEALTH_COLORS.bad, weight: 2, dashArray: '2 4' },
	oneWay: {
		color: HEALTH_COLORS.warn,
		weight: 2,
		dashArray: '1 6',
		lineCap: 'round',
	},
}

/** Repeaters drawn on a route but not as nodes (ghosts) */
export const GHOST_COLORS = {
	fill: '#9e9e9e',
	stroke: '#616161',
	// the outline-only ghost vanishes on a dark surface with the light stroke
	strokeDark: '#bdbdbd',
}

/**
 * SVG points of a regular polygon with `count` corners around (cx, cy),
 * or with `inner` a star with `count` points
 */
export function polygon(cx, cy, r, count, inner = null) {
	const pts = []
	const steps = inner ? count * 2 : count
	for (let i = 0; i < steps; i++) {
		const radius = inner && i % 2 ? inner : r
		const a = (Math.PI * 2 * i) / steps - Math.PI / 2
		pts.push(
			`${(cx + radius * Math.cos(a)).toFixed(1)},${(cy + radius * Math.sin(a)).toFixed(1)}`,
		)
	}
	return pts.join(' ')
}

/**
 * A node marker's shape as SVG markup for a 24 x 24 box: a star for the
 * controller, a hexagon for mains powered nodes, a square for battery ones
 */
export function nodeShapeSvg(type, fill, stroke = 'none') {
	const paint = `fill="${fill}" stroke="${stroke}" stroke-width="1.5"`
	if (type === 'controller') {
		return `<polygon points="${polygon(12, 12, 12, 5, 5)}" ${paint}/>`
	}
	if (type === 'mains') {
		return `<polygon points="${polygon(12, 12, 10, 6)}" ${paint}/>`
	}
	return `<rect x="3" y="3" width="18" height="18" rx="2" ${paint}/>`
}

/** Which of nodeShapeSvg's shapes a node gets */
export function nodeShapeType(node) {
	if (node.isControllerNode) return 'controller'
	return node.isListening ? 'mains' : 'battery'
}

/** An RSSI value as reported (dBm or an RssiError code), or null when not measured */
export function toRssi(value) {
	return value == null || value === RssiError.NotAvailable ? null : value
}

/** "-74 dBm", "No signal detected" etc., as the graph labels its edges */
export function rssiLabel(rssi) {
	return rssi == null ? '' : rssiToString(rssi)
}

/**
 * A node's name for labels, or "NodeID <id>" when it has none. A name of
 * nothing but spaces, control or format characters (e.g. a zero-width
 * space) counts as none, or the label would be invisible.
 */
export function nodeName(node) {
	const name = node.name ?? ''
	return /^[\s\p{C}]*$/u.test(name) ? `NodeID ${node.id}` : name
}

/** The key a floorplan stores a node under: zwave:<home ID in hex>:<node ID> */
export function deviceKey(homeHex, nodeId) {
	return `zwave:${(homeHex || '').replace(/^0x/, '')}:${nodeId}`
}

/** 'failed' takes precedence over 'dead' */
export function statusOf(node) {
	if (node.failed) return 'failed'
	if (!node.available) return 'dead'
	return 'ok'
}

/** A node's label with its status in front, e.g. "DEAD: Kitchen" */
export function labelOf(node) {
	const status = statusOf(node)
	if (status === 'failed') return `FAILED: ${nodeName(node)}`
	if (status === 'dead') return `DEAD: ${nodeName(node)}`
	return nodeName(node)
}

export function lwrOf(node) {
	return node.statistics?.lwr ?? null
}

export function nlwrOf(node) {
	return node.statistics?.nlwr ?? null
}

/**
 * The routes a node is drawn with, as [kind, route, backupOnly]: the LWR as
 * the 'main' route and the NLWR as the 'backup' one. With no LWR the NLWR
 * is drawn as the main route, and `backupOnly` says so.
 */
function routesOf(node) {
	const lwr = lwrOf(node)
	const nlwr = nlwrOf(node)
	const out = []
	if (lwr) out.push(['main', lwr, false])
	if (nlwr) out.push([lwr ? 'backup' : 'main', nlwr, !lwr])
	return out
}

export function hopsOf(node) {
	const route = lwrOf(node) ?? nlwrOf(node)
	return route ? (route.repeaters?.length ?? 0) + 1 : null
}

export function nodeColor(node) {
	if (node.isControllerNode) return CONTROLLER_COLOR
	if (statusOf(node) !== 'ok') return DEAD_COLOR
	const hops = hopsOf(node)
	return hops ? hopColor(hops) : UNKNOWN_COLOR
}

export function batteryLevelClass(level) {
	if (level == null) return null
	if (level <= BATTERY_LOW.bad) return 'bad'
	return level <= BATTERY_LOW.warn ? 'warn' : 'ok'
}

/** "3 h ago" style age of a ms-since-epoch time */
export function agoLabel(ms, now = Date.now()) {
	if (!ms) return 'never'
	const s = Math.max(0, Math.round((now - ms) / 1000))
	if (s < 90) return 'just now'
	if (s < 5400) return `${Math.round(s / 60)} min ago`
	if (s < 129600) return `${Math.round(s / 3600)} h ago`
	return `${Math.round(s / 86400)} days ago`
}

function controllerIdOf(nodes) {
	return nodes.find((n) => n.isControllerNode)?.id ?? 1
}

/**
 * A route's hops as the graph draws them: controller → repeaters → node.
 * Hop i carries `rssi` (i = 0) or `repeaterRSSI[i - 1]`.
 */
export function routeSegments(node, route, controllerId) {
	const segs = []
	const reps = route.repeaters ?? []
	const rate = route.routeSpeed ?? route.protocolDataRate ?? null
	for (let i = 0; i <= reps.length; i++) {
		segs.push({
			from: i === 0 ? controllerId : reps[i - 1],
			to: i < reps.length ? reps[i] : node.id,
			rssi: toRssi(i === 0 ? route.rssi : route.repeaterRSSI?.[i - 1]),
			rate,
		})
	}
	return segs
}

/** The key of the line of `kind` between nodes a and b, either way round */
export const linkKey = (kind, a, b) =>
	`${kind}:${Math.min(a, b)}-${Math.max(a, b)}`

/**
 * What a floorplan map draws: { links, ghosts, pos }, see buildLinks and
 * placeGhosts. `shown`: Set of node ids. `positioned`: Map id → [y, x] of
 * every node with a position on this map.
 */
export function mapView(nodes, shown, positioned) {
	const cid = controllerIdOf(nodes)
	const drawn = new Map()
	for (const [id, p] of positioned) if (shown.has(id)) drawn.set(id, p)
	const paths = routePaths(nodes, drawn, cid)
	const { ghosts, pos } = placeGhosts(paths, shown, positioned, drawn)
	const links = buildLinks(nodes, paths, shown, ghosts, pos, cid)
	return { links, ghosts: [...ghosts.values()], pos }
}

/**
 * The routes mapView draws, main routes first: every route of a node with a
 * spot here, as { kind, n, route, path, backupOnly }, `path` running
 * controller → repeaters → node over nodes that exist
 */
function routePaths(nodes, drawn, cid) {
	const ids = new Set(nodes.map((n) => n.id))
	const paths = []
	for (const n of nodes) {
		// a route is drawn once its node has a spot here, not before
		if (!drawn.has(n.id)) continue
		for (const [kind, route, backupOnly] of routesOf(n)) {
			const path = [cid, ...(route.repeaters ?? []), n.id].filter((id) =>
				ids.has(id),
			)
			paths.push({ kind, n, route, path, backupOnly })
		}
	}
	// main routes first, so a node on both kinds of route is a 'main' ghost
	return paths.sort(
		(a, b) => (a.kind === 'main' ? 0 : 1) - (b.kind === 'main' ? 0 : 1),
	)
}

/**
 * Ghosts: nodes on a shown node's route that aren't drawn as nodes (hidden
 * repeaters, or shown ones not placed yet). A ghost sits at its position on
 * this map when it has one, else midway between its nearest positioned
 * neighbors on the route (`approx`). Its kind is 'main' if any main route
 * uses it, else 'backup', so the backup routes layer hides it. `routes`
 * lists the { id, kind } routes it repeats for. Returns { ghosts: Map id →
 * ghost, pos: `drawn` plus the ghosts' spots }.
 */
function placeGhosts(paths, shown, positioned, drawn) {
	const pos = new Map(drawn)
	const ghosts = new Map()
	const addGhost = (id, kind, p, approx) => {
		pos.set(id, p)
		ghosts.set(id, {
			id,
			kind,
			pos: p,
			approx,
			shown: approx && shown.has(id),
			routes: [],
		})
	}
	for (const { kind, path } of paths) {
		// exact ghosts: hidden nodes on the route with a position here
		for (const id of path) {
			if (pos.has(id) || shown.has(id) || !positioned.has(id)) continue
			addGhost(id, kind, positioned.get(id), false)
		}
		// then anything still without a position: interpolate along the route
		for (let i = 0; i < path.length; i++) {
			if (pos.has(path[i])) continue
			const p = between(path, i, pos)
			if (p) addGhost(path[i], kind, p, true)
		}
	}
	// whose routes each ghost repeats for
	for (const { kind, n, path } of paths) {
		for (const id of path) {
			const g = ghosts.get(id)
			if (g && !g.routes.some((r) => r.id === n.id && r.kind === kind)) {
				g.routes.push({ id: n.id, kind })
			}
		}
	}
	return { ghosts, pos }
}

/**
 * A spot for path[i] on the line between the nearest positioned nodes
 * before and after it on the path, spaced by their distance in hops, or
 * null when one side has none
 */
function between(path, i, pos) {
	let j = i - 1
	while (j >= 0 && !pos.has(path[j])) j--
	let k = i + 1
	while (k < path.length && !pos.has(path[k])) k++
	if (j < 0 || k >= path.length) return null
	const [a, b] = [pos.get(path[j]), pos.get(path[k])]
	const t = (i - j) / (k - j)
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

/**
 * The lines mapView draws: route hops of shown nodes placed on this map,
 * their failed hops, and neighbor lines between shown, positioned nodes.
 * Each is { kind: 'main'|'backup'|'failed'|'neighbor', a, b, rate, routes,
 * backupOnly }, `backupOnly` listing the routes that are a backup route
 * drawn as the main one because their node has no main route. RSSI isn't
 * part of a link, so a signal change doesn't change what is drawn: see
 * linkRssi.
 */
function buildLinks(nodes, paths, shown, ghosts, pos, cid) {
	const links = new Map()
	const add = (kind, a, b, extra = {}) => {
		if (!pos.has(a) || !pos.has(b) || a === b) return
		const key = linkKey(kind, a, b)
		const l = links.get(key) ?? {
			kind,
			a,
			b,
			rate: null,
			routes: [],
			backupOnly: [],
		}
		if (l.rate === null && extra.rate !== undefined) l.rate = extra.rate
		if (extra.route !== undefined && !l.routes.includes(extra.route)) {
			l.routes.push(extra.route)
			if (extra.backupOnly) l.backupOnly.push(extra.route)
		}
		links.set(key, l)
	}
	for (const { kind, n, route, path, backupOnly } of paths) {
		// along `path`, which bridges repeaters no longer in the mesh
		const repeaters = path.filter((id) => id !== cid && id !== n.id)
		for (const s of routeSegments(n, { ...route, repeaters }, cid)) {
			add(kind, s.from, s.to, {
				rate: s.rate,
				route: n.id,
				backupOnly,
			})
		}
		if (route.routeFailedBetween) {
			const [a, b] = route.routeFailedBetween
			add('failed', a, b, { route: n.id })
		}
	}
	for (const n of nodes) {
		if (!shown.has(n.id) || ghosts.has(n.id)) continue
		for (const nb of n.neighbors ?? []) {
			if (shown.has(nb) && !ghosts.has(nb)) add('neighbor', n.id, nb)
		}
	}
	return [...links.values()]
}

/**
 * The current RSSI of a route link from mapView, read from the first of
 * its routes that measured it, or null
 */
export function linkRssi(nodes, link) {
	const cid = controllerIdOf(nodes)
	for (const id of link.routes) {
		const n = nodes.find((x) => x.id === id)
		const route = n && routesOf(n).find(([kind]) => kind === link.kind)?.[1]
		if (!route) continue
		for (const s of routeSegments(n, route, cid)) {
			const same =
				(s.from === link.a && s.to === link.b) ||
				(s.from === link.b && s.to === link.a)
			if (same && s.rssi != null) return s.rssi
		}
	}
	return null
}

/**
 * What a node's drawing depends on, as a string that changes only when the
 * drawing does: route shapes (repeaters, data rate, failed hop) but not
 * RSSI, which updates often and is read when a tooltip opens
 */
export function drawnShapeKey(n) {
	const shape = (r) =>
		r && [
			r.repeaters,
			r.routeSpeed ?? r.protocolDataRate,
			r.routeFailedBetween,
		]
	return JSON.stringify([
		n.id,
		n.name,
		n.loc,
		n.failed,
		n.available,
		n.isControllerNode,
		n.isListening,
		n.isFrequentListening,
		n.neighbors,
		n.minBatteryLevel,
		shape(lwrOf(n)),
		shape(nlwrOf(n)),
	])
}

export function hopLevel(rssi) {
	if (rssi == null || rssi === RssiError.ReceiverSaturated) return null
	if (rssi === RssiError.NoSignalDetected || rssi <= HEALTH.veryWeakRssi) {
		return 'bad'
	}
	return !isRssiError(rssi) && rssi <= HEALTH.weakRssi ? 'warn' : null
}

/** Flag a node with no or few neighbors */
function flagNeighborCount(n, flag) {
	const count = n.neighbors?.length ?? 0
	if (count === 0) flag(n.id, 'bad', 'Isolated, no neighbors')
	else if (count < HEALTH.fewNeighbors) {
		flag(n.id, 'warn', `Only ${count} neighbor${count === 1 ? '' : 's'}`)
	}
}

/** The worst hop level on a route, or null, adding its weak hops to `hops` */
function weakHops(n, kind, route, cid, hops) {
	let worst = null
	for (const s of routeSegments(n, route, cid)) {
		const level = hopLevel(s.rssi)
		if (!level) continue
		const key = linkKey(kind, s.from, s.to)
		if (!hops.has(key) || level === 'bad') {
			hops.set(key, { a: s.from, b: s.to, kind, level, rssi: s.rssi })
		}
		if (worst !== 'bad') worst = level
	}
	return worst
}

/**
 * Mesh-health flags:
 *  nodes: Map id → { level: 'warn'|'bad', reasons: [text] }
 *    bad:  no neighbors at all; a failed hop on its last working route
 *    warn: fewer than HEALTH.fewNeighbors neighbors; no route statistics;
 *          a weak hop on its main route; running on its backup route only
 *    Neighbor counts are judged only once neighbor tables are known for most
 *    of the mesh (they are a cache, empty until refreshed). Dead and failed
 *    are already shown by the node color, so they aren't repeated.
 *  hops: [{ a, b, kind, level, rssi }] weak route hops
 *  oneWay: [{ from, to }] `from` lists `to` as a neighbor but not the other
 *    way round (both tables known)
 */
export function meshHealth(nodes) {
	const cid = controllerIdOf(nodes)
	const byId = new Map(nodes.map((n) => [n.id, n]))
	const tablesKnown = neighborTablesKnown(nodes)
	const flags = new Map()
	const flag = (id, level, reason) => {
		const f = flags.get(id) ?? { level, reasons: [] }
		if (level === 'bad') f.level = 'bad'
		f.reasons.push(reason)
		flags.set(id, f)
	}
	const hops = new Map()
	for (const n of nodes) {
		if (n.isControllerNode) continue
		const ok = statusOf(n) === 'ok'
		if (tablesKnown && ok && n.neighbors != null) flagNeighborCount(n, flag)
		if (!lwrOf(n) && !nlwrOf(n)) {
			if (ok) flag(n.id, 'warn', 'No route statistics yet')
		} else if (!lwrOf(n)) {
			flag(
				n.id,
				'warn',
				'Running on its backup route (no last working route)',
			)
		}
		for (const [kind, route] of routesOf(n)) {
			if (route.routeFailedBetween && kind === 'main') {
				flag(
					n.id,
					'bad',
					`Failed hop ${route.routeFailedBetween.join(' → ')}`,
				)
			}
			const worst = weakHops(n, kind, route, cid, hops)
			if (worst && kind === 'main') {
				flag(n.id, worst, 'Weak signal on its route')
			}
		}
	}
	const oneWay = []
	for (const n of nodes) {
		for (const nb of n.neighbors ?? []) {
			const other = byId.get(nb)
			if (isOneWay(n.id, other, tablesKnown)) {
				oneWay.push({ from: n.id, to: nb })
			}
		}
	}
	return { nodes: flags, hops: [...hops.values()], oneWay }
}

// Empty tables may still be waiting for their first cache refresh.
function neighborTablesKnown(nodes) {
	const known = nodes.filter((n) => n.neighbors?.length).length
	return nodes.length > 1 && known >= (nodes.length - 1) / 2
}

function isOneWay(id, other, tablesKnown) {
	const table = other?.neighbors
	return (
		table != null &&
		(table.length > 0 || tablesKnown) &&
		!table.includes(id)
	)
}

/** Unlike the floorplan, the graph draws one-way pairs only as dotted lines. */
export function neighborPairs(nodes) {
	const tablesKnown = neighborTablesKnown(nodes)
	const byId = new Map(nodes.map((n) => [n.id, n]))
	const pairs = new Map()
	for (const n of nodes) {
		for (const nb of n.neighbors ?? []) {
			const other = byId.get(nb)
			if (!other || isOneWay(n.id, other, tablesKnown)) continue
			const [a, b] = n.id < nb ? [n.id, nb] : [nb, n.id]
			pairs.set(`${a}-${b}`, { a, b })
		}
	}
	return [...pairs.values()]
}

/**
 * The part of `health` (from meshHealth) a floorplan map shows: flagged
 * nodes drawn on it (`nodeIds`), weak hops on the route lines it draws
 * (`links` from mapView), and one-way neighbor entries between nodes drawn on
 * it. The map's rings, "!" marks, dotted lines and the health card all use
 * this, so they agree.
 */
export function visibleHealth(health, links, nodeIds) {
	const drawn = new Set(
		links
			.filter((l) => l.kind === 'main')
			.map((l) => linkKey('main', l.a, l.b)),
	)
	return {
		nodes: new Map([...health.nodes].filter(([id]) => nodeIds.has(id))),
		hops: health.hops.filter(
			(h) => h.kind === 'main' && drawn.has(linkKey('main', h.a, h.b)),
		),
		oneWay: health.oneWay.filter(
			(w) => nodeIds.has(w.from) && nodeIds.has(w.to),
		),
	}
}

/**
 * Starting spots for nodes not placed yet: a grid along the bottom of the
 * canvas, filled bottom row first, sorted by location, name and ID. Grid
 * cells near an already placed node (`occupied`, [x, y] canvas px) are
 * skipped, and the grid gets finer until every node fits. The controller
 * goes in the middle instead, so it stands out.
 * Returns [{ id, x, y }] in canvas px (y down).
 */
export function gridPlacements(nodes, occupied, widthPx, heightPx) {
	const controller = nodes.find((n) => n.isControllerNode)
	if (controller) {
		const center = [Math.round(widthPx / 2), Math.round(heightPx / 2)]
		const rest = gridPlacements(
			nodes.filter((n) => n !== controller),
			[...occupied, center],
			widthPx,
			heightPx,
		)
		return [{ id: controller.id, x: center[0], y: center[1] }, ...rest]
	}
	const sorted = [...nodes].sort(
		(a, b) =>
			(a.loc ?? '').localeCompare(b.loc ?? '') ||
			(a.name ?? '').localeCompare(b.name ?? '') ||
			a.id - b.id,
	)
	for (let perRow = 16; ; perRow = Math.ceil(perRow * 1.5)) {
		const step = widthPx / perRow
		const rows = Math.max(1, Math.floor(heightPx / step))
		const cells = []
		for (let row = 0; row < rows && cells.length < sorted.length; row++) {
			const y = heightPx - step * (row + 0.5)
			for (
				let col = 0;
				col < perRow && cells.length < sorted.length;
				col++
			) {
				const x = step * (col + 0.5)
				const near = occupied.some(
					([ox, oy]) => Math.hypot(ox - x, oy - y) < step * 0.6,
				)
				if (!near) cells.push([x, y])
			}
		}
		// past one cell per pixel nothing finer helps: stack what's left
		if (cells.length === sorted.length || step < 1) {
			return sorted.map((n, i) => {
				const [x, y] = cells[i] ??
					cells[cells.length - 1] ?? [0, heightPx]
				return { id: n.id, x: Math.round(x), y: Math.round(y) }
			})
		}
	}
}
