import { describe, it, expect } from 'vitest'
import { RssiError } from '@zwave-js/core'
import {
	agoLabel,
	batteryLevelClass,
	gridPlacements,
	mapView,
	meshHealth,
	neighborPairs,
	nodeColor,
	labelOf,
	nodeName,
	nodeShapeSvg,
	nodeShapeType,
	polygon,
	RATE_LEGEND,
	rateColor,
	routeSegments,
	deviceKey,
	drawnShapeKey,
	hopColor,
	hopLevel,
	linkRssi,
	HOP_LEGEND,
	rssiLabel,
	statusOf,
	toRssi,
	visibleHealth,
} from './meshView.js'

// store node objects, values from a live 11.24.2 mesh (2026-10-09)
const route = (repeaters, rssi, repeaterRSSI, rate, routeFailedBetween) => ({
	repeaters,
	rssi,
	repeaterRSSI,
	protocolDataRate: rate,
	...(routeFailedBetween ? { routeFailedBetween } : {}),
})
const node = (id, { lwr, nlwr, ...extra } = {}) => ({
	id,
	name: `n${id}`,
	loc: '',
	available: true,
	failed: false,
	neighbors: [],
	statistics: { lwr, nlwr },
	...extra,
})

const NODES = [
	node(1, { isControllerNode: true }),
	node(2, { lwr: route([], -76, [], 3), neighbors: [1, 3] }),
	node(3, { lwr: route([2], -75, [127], 1), neighbors: [2] }),
	node(59, { lwr: route([2, 3], -75, [127, -74], 3) }),
	node(68, { nlwr: route([], 127, [], 3) }),
	node(75, { available: false }),
	node(78, { lwr: route([2], -94, [-95], 1, [2, 78]) }),
]

describe('meshView', () => {
	it('names nodes, falling back to the ID when the name is invisible', () => {
		expect(nodeName({ id: 5, name: 'Kitchen' })).toBe('Kitchen')
		for (const name of [undefined, '', '  ', '\u200b', '\u0007 ']) {
			expect(nodeName({ id: 63, name })).toBe('NodeID 63')
		}
	})

	it('builds floorplan device keys with or without 0x', () => {
		expect(deviceKey('0xcdfbb3c7', 5)).toBe('zwave:cdfbb3c7:5')
		expect(deviceKey('cdfbb3c7', 5)).toBe('zwave:cdfbb3c7:5')
	})

	it('has one legend entry per hop color, 5+ hops included', () => {
		expect(HOP_LEGEND.map(([label]) => label)).toEqual([
			'Controller',
			'1 hop',
			'2 hops',
			'3 hops',
			'4 hops',
			'5+ hops',
			'Dead / failed',
			'Unknown',
		])
		expect([1, 4, 5, 9].map(hopColor)).toEqual([
			'#00BCD4',
			'#E77E23',
			'#4a148c',
			'#4a148c',
		])
	})

	it('colors nodes by hop count, 5+ hops dark purple', () => {
		expect(nodeColor(NODES[0])).toBe('#7e57c2')
		expect(nodeColor(NODES[1])).toBe('#00BCD4')
		expect(nodeColor(NODES[3])).toBe('#F1C40F')
		const far = (n) =>
			node(9, { lwr: route([...Array(n).keys()], -75, [], 3) })
		expect(nodeColor(far(4))).toBe('#4a148c')
		expect(nodeColor(far(6))).toBe('#4a148c')
		// NLWR is used when there is no LWR
		expect(nodeColor(NODES[4])).toBe('#00BCD4')
		expect(nodeColor(NODES[5])).toBe('#8b0000')
		expect(nodeColor(node(9))).toBe('#666666')
		expect(statusOf(node(9, { failed: true, available: false }))).toBe(
			'failed',
		)
	})

	it('puts one status in front of a label, failed first', () => {
		const n = (extra) => ({
			id: 5,
			name: 'Kitchen',
			available: true,
			...extra,
		})
		expect(labelOf(n())).toBe('Kitchen')
		expect(labelOf(n({ available: false }))).toBe('DEAD: Kitchen')
		expect(labelOf(n({ failed: true, available: false }))).toBe(
			'FAILED: Kitchen',
		)
		expect(labelOf({ id: 7, available: false })).toBe('DEAD: NodeID 7')
	})

	it('maps RSSI error codes and labels hops controller → repeaters → node', () => {
		expect([127, 126, 125, -60, undefined].map(toRssi)).toEqual([
			null,
			126,
			125,
			-60,
			null,
		])
		const segs = routeSegments(NODES[3], NODES[3].statistics.lwr, 1)
		expect(segs.map((s) => [s.from, s.to, s.rssi])).toEqual([
			[1, 2, -75],
			[2, 3, null],
			[3, 59, -74],
		])
		expect([1, 2, 3, 4, undefined].map(rateColor)).toEqual([
			'#8b0000',
			'#F1C40F',
			'#2DCC70',
			'#3F51B5',
			'#666666',
		])
		// the legend uses the same colors as the lines
		expect(RATE_LEGEND.map(([, c]) => c)).toEqual(
			[1, 2, 3, 4].map(rateColor),
		)
		expect(rssiLabel(-74)).toBe('-74 dBm')
		expect(rssiLabel(null)).toBe('')
		expect(rssiLabel(125)).toBe('No signal detected')
	})

	it('map view: hidden repeaters on shown routes become ghosts', () => {
		// 59 routes 1 → 2 → 3 → 59; only 59 and the controller are shown,
		// 2 is placed on this map, 3 isn't
		const v = mapView(
			NODES,
			new Set([1, 59]),
			new Map([
				[1, [0, 0]],
				[2, [0, 100]],
				[59, [0, 400]],
				[75, [9, 9]],
			]),
		)
		const g = Object.fromEntries(v.ghosts.map((x) => [x.id, x]))
		// only route repeaters, not other hidden nodes
		expect(Object.keys(g).map(Number)).toEqual([2, 3])
		expect([g[2].approx, g[2].pos]).toEqual([false, [0, 100]])
		expect(g[2].routes).toEqual([{ id: 59, kind: 'main' }])
		// unplaced: midway between its route neighbors
		expect([g[3].approx, g[3].pos, g[3].kind]).toEqual([
			true,
			[0, 250],
			'main',
		])
		expect(v.links.map((l) => `${l.kind}:${l.a}-${l.b}`).sort()).toEqual([
			'main:1-2',
			'main:2-3',
			'main:3-59',
		])
		expect(v.pos.has(75)).toBe(false)

		// shown but not placed, and on a route: an approximate ghost
		const v2 = mapView(
			NODES,
			new Set([1, 2, 3, 59]),
			new Map([
				[1, [0, 0]],
				[2, [0, 100]],
				[59, [0, 400]],
			]),
		)
		const g3 = v2.ghosts.find((x) => x.id === 3)
		expect([g3.approx, g3.shown]).toEqual([true, true])
		expect(
			v2.links.some(
				(l) => l.kind === 'neighbor' && l.a === 2 && l.b === 1,
			),
		).toBe(true)
		// no neighbor lines to a node that is only a ghost
		expect(
			v2.links.some(
				(l) => l.kind === 'neighbor' && (l.a === 3 || l.b === 3),
			),
		).toBe(false)

		// repeaters on backup routes only are 'backup' ghosts
		const extra = [
			...NODES,
			node(80, {
				lwr: route([], -60, [], 3),
				nlwr: route([68], -70, [-71], 3),
			}),
		]
		const v3 = mapView(
			extra,
			new Set([1, 80]),
			new Map([
				[1, [0, 0]],
				[80, [0, 200]],
			]),
		)
		expect(v3.ghosts.map((x) => [x.id, x.kind, x.pos, x.routes])).toEqual([
			[68, 'backup', [0, 100], [{ id: 80, kind: 'backup' }]],
		])

		// 68 has only a backup route: drawn as its route, marked backup-only;
		// a hop shared with a real route isn't
		const v7 = mapView(
			[...NODES, node(81, { nlwr: route([2], -70, [-71], 3) })],
			new Set([1, 2, 68, 81]),
			new Map([
				[1, [0, 0]],
				[2, [0, 100]],
				[68, [0, 200]],
				[81, [0, 300]],
			]),
		)
		const link = (a, b) =>
			v7.links.find((l) => l.kind === 'main' && l.a === a && l.b === b)
		expect(link(1, 68).backupOnly).toEqual([68])
		expect([link(1, 2).routes, link(1, 2).backupOnly]).toEqual([
			[2, 81],
			[81],
		])
		expect(link(2, 81).backupOnly).toEqual([81])

		// a shown node that isn't placed has no route yet, so its hidden
		// repeater isn't drawn either: no line ending at a ghost
		const v6 = mapView(
			NODES,
			new Set([1, 59]),
			new Map([
				[1, [0, 0]],
				[2, [0, 100]],
				[3, [0, 200]],
			]),
		)
		expect([v6.ghosts.length, v6.links.length]).toEqual([0, 0])

		// no positioned anchor on one side: nothing is drawn
		const v4 = mapView(NODES, new Set([59]), new Map([[59, [0, 400]]]))
		expect([v4.ghosts.length, v4.links.length]).toEqual([0, 0])

		// failed hops are drawn
		const v5 = mapView(
			NODES,
			new Set([1, 2, 78]),
			new Map([
				[1, [0, 0]],
				[2, [0, 100]],
				[78, [0, 200]],
			]),
		)
		expect(v5.links.some((l) => l.kind === 'failed')).toBe(true)

		// a stale route through a removed repeater bridges over it
		const v8 = mapView(
			[NODES[0], node(9, { lwr: route([40], -70, [-71], 3) })],
			new Set([1, 9]),
			new Map([
				[1, [0, 0]],
				[9, [0, 100]],
			]),
		)
		expect(v8.links.map((l) => [l.kind, l.a, l.b])).toEqual([
			['main', 1, 9],
		])
	})

	it('reads link RSSI from the current statistics, keeping it out of the drawing', () => {
		const all = new Set(NODES.map((n) => n.id))
		const pos = new Map(NODES.map((n, i) => [n.id, [0, i * 10]]))
		const link = (nodes, a, b) =>
			mapView(nodes, all, pos).links.find(
				(l) => l.kind === 'main' && l.a === a && l.b === b,
			)
		// 2 → 3 is measured by no route (127 = not available)
		expect(linkRssi(NODES, link(NODES, 2, 3))).toBeNull()
		const l = link(NODES, 3, 59)
		expect(l).not.toHaveProperty('rssi')
		expect(linkRssi(NODES, l)).toBe(-74)
		const louder = NODES.map((n) =>
			n.id === 59
				? node(59, { lwr: route([2, 3], -75, [127, -60], 3) })
				: n,
		)
		expect(linkRssi(louder, l)).toBe(-60)
		// a new RSSI keeps the drawing key, a new repeater or data rate doesn't
		const key = (n) => drawnShapeKey(n)
		const n59 = NODES.find((n) => n.id === 59)
		expect(key(louder.find((n) => n.id === 59))).toBe(key(n59))
		expect(key(node(59, { lwr: route([2], -75, [127], 3) }))).not.toBe(
			key(n59),
		)
		expect(
			key(node(59, { lwr: route([2, 3], -75, [127, -74], 1) })),
		).not.toBe(key(n59))
	})

	it('flags isolated, few neighbors, weak hops, backup-only, failed hops, one-way links', () => {
		const h = meshHealth(NODES)
		const f = (id) => h.nodes.get(id)
		// tables known for 2 of 7 nodes: too few to judge neighbor counts
		expect(f(59)?.reasons.some((r) => /neighbor/i.test(r))).toBeFalsy()
		expect(f(78)).toEqual({
			level: 'bad',
			reasons: ['Failed hop 2 → 78', 'Weak signal on its route'],
		})
		expect(f(68).reasons[0]).toBe(
			'Running on its backup route (no last working route)',
		)
		// dead is shown by the color already
		expect(f(75)).toBeUndefined()
		expect(h.hops.map((x) => [x.a, x.b, x.level])).toEqual([
			[1, 2, 'warn'],
			[2, 78, 'bad'],
		])
		// node 2 lists 1, but 1 has no table to compare
		expect(h.oneWay).toEqual([])
		expect(neighborPairs(NODES)).toContainEqual({ a: 2, b: 1 })

		const mesh = [
			node(1, { isControllerNode: true, neighbors: [2, 3] }),
			node(2, { lwr: route([], -60, [], 3), neighbors: [1, 3] }),
			// 2 lists 3, 3 doesn't list 2
			node(3, { lwr: route([], -60, [], 3), neighbors: [1] }),
			node(4, { lwr: route([], -60, [], 3), neighbors: [] }),
			node(5),
		]
		const h2 = meshHealth(mesh)
		expect(h2.nodes.get(4)).toEqual({
			level: 'bad',
			reasons: ['Isolated, no neighbors'],
		})
		expect(h2.nodes.get(3)).toEqual({
			level: 'warn',
			reasons: ['Only 1 neighbor'],
		})
		expect(h2.nodes.get(5).reasons).toContain('No route statistics yet')
		expect(h2.oneWay).toEqual([{ from: 2, to: 3 }])
		// no signal is a very weak hop
		const h3 = meshHealth([
			node(1, { isControllerNode: true }),
			node(2, { lwr: route([], 125, [], 3) }),
		])
		expect(h3.nodes.get(2).level).toBe('bad')
	})

	it('draws node shapes the same for the map and the legend', () => {
		expect(polygon(12, 12, 10, 6).split(' ')).toHaveLength(6)
		// a star has an inner and an outer point per tip
		expect(polygon(12, 12, 12, 5, 5).split(' ')).toHaveLength(10)
		expect(nodeShapeType({ isControllerNode: true })).toBe('controller')
		expect(nodeShapeType({ isListening: true })).toBe('mains')
		expect(nodeShapeType({ isListening: false })).toBe('battery')
		expect(nodeShapeSvg('controller', '#123')).toBe(
			`<polygon points="${polygon(12, 12, 12, 5, 5)}" fill="#123" stroke="none" stroke-width="1.5"/>`,
		)
		expect(nodeShapeSvg('battery', '#123', '#fff')).toContain('<rect ')
	})

	it('keeps a solid link until the other node reports neighbors', () => {
		const mesh = [
			node(1, { isControllerNode: true, neighbors: [2, 3] }),
			node(2, { neighbors: [] }),
			node(3, { neighbors: [1] }),
		]
		expect(meshHealth(mesh).oneWay).toEqual([])
		expect(neighborPairs(mesh)).toContainEqual({ a: 1, b: 2 })

		mesh[1].neighbors = [3]
		expect(meshHealth(mesh).oneWay).toContainEqual({ from: 1, to: 2 })
		expect(neighborPairs(mesh)).not.toContainEqual({ a: 1, b: 2 })
		expect(neighborPairs(mesh, { includeOneWay: true })).toContainEqual({
			a: 1,
			b: 2,
		})
	})

	it('pairs neighbors once, without one-way entries', () => {
		const mesh = [
			node(1, { isControllerNode: true, neighbors: [2, 3] }),
			node(2, { neighbors: [1, 3] }),
			// doesn't list 2 back: 2 → 3 is one-way
			node(3, { neighbors: [1] }),
			node(4, { neighbors: [4, 5, 99] }),
			node(5),
		]
		expect(neighborPairs(mesh)).toEqual([
			{ a: 1, b: 2 },
			{ a: 1, b: 3 },
			{ a: 4, b: 5 },
		])
		expect(neighborPairs(mesh, { includeOneWay: true })).toEqual([
			{ a: 1, b: 2 },
			{ a: 1, b: 3 },
			{ a: 2, b: 3 },
			{ a: 4, b: 5 },
		])
		expect(neighborPairs([node(1), node(2)])).toEqual([])
	})

	it('limits weak hops and one-way entries to what the map draws', () => {
		const mesh = [
			node(1, { isControllerNode: true, neighbors: [2, 3, 4] }),
			// weak hop 1-2
			node(2, { lwr: route([], -90, [], 3), neighbors: [1, 3] }),
			// weak hop 1-3; 2 lists 3, 3 doesn't list 2
			node(3, { lwr: route([], -90, [], 3), neighbors: [1] }),
			node(4, { lwr: route([], -60, [], 3), neighbors: [1] }),
		]
		const h = meshHealth(mesh)
		expect(h.hops).toHaveLength(2)
		expect(h.oneWay).toEqual([{ from: 2, to: 3 }])
		// only 1 and 2 placed: 3's route and the 2→3 entry aren't drawn
		const view = mapView(
			mesh,
			new Set([1, 2, 3, 4]),
			new Map([
				[1, [0, 0]],
				[2, [0, 100]],
			]),
		)
		const v = visibleHealth(h, view.links, new Set([1, 2]))
		expect(v.hops.map((x) => [x.a, x.b])).toEqual([[1, 2]])
		expect(v.oneWay).toEqual([])
		// with 3 placed too, both show
		const all = mapView(
			mesh,
			new Set([1, 2, 3, 4]),
			new Map([
				[1, [0, 0]],
				[2, [0, 100]],
				[3, [0, 200]],
			]),
		)
		const v2 = visibleHealth(h, all.links, new Set([1, 2, 3]))
		expect(v2.hops).toHaveLength(2)
		expect(v2.oneWay).toEqual([{ from: 2, to: 3 }])
	})

	it('limits flagged nodes to the ones drawn', () => {
		const mesh = [
			node(1, { isControllerNode: true, neighbors: [2, 3] }),
			node(2, { lwr: route([], -90, [], 3), neighbors: [1] }),
			node(3, { lwr: route([], -90, [], 3), neighbors: [1] }),
		]
		const h = meshHealth(mesh)
		expect([...h.nodes.keys()]).toEqual([2, 3])
		const v = visibleHealth(h, [], new Set([1, 2]))
		expect([...v.nodes.keys()]).toEqual([2])
		expect(v.nodes.get(2)).toBe(h.nodes.get(2))
	})

	it('leaves out weak hops on backup routes', () => {
		const mesh = [
			node(1, { isControllerNode: true, neighbors: [2, 3] }),
			// good main route via 3, weak direct backup 1-2
			node(2, {
				lwr: route([3], -60, [-60], 3),
				nlwr: route([], -90, [], 3),
				neighbors: [1, 3],
			}),
			node(3, { lwr: route([], -60, [], 3), neighbors: [1, 2] }),
		]
		const h = meshHealth(mesh)
		expect(h.hops).toEqual([
			expect.objectContaining({ a: 1, b: 2, kind: 'backup' }),
		])
		const view = mapView(
			mesh,
			new Set([1, 2, 3]),
			new Map([
				[1, [0, 0]],
				[2, [0, 100]],
				[3, [100, 0]],
			]),
		)
		expect(view.links.some((l) => l.kind === 'backup')).toBe(true)
		const v = visibleHealth(h, view.links, new Set([1, 2, 3]))
		expect(v.hops).toEqual([])
		expect(v.nodes.size).toBe(0)
	})

	it('shows nothing for an empty mesh or map', () => {
		const empty = meshHealth([])
		const v = visibleHealth(empty, [], new Set())
		expect(v.nodes.size).toBe(0)
		expect(v.hops).toEqual([])
		expect(v.oneWay).toEqual([])
		// flags exist but nothing is drawn (e.g. before the home ID is known)
		const h = meshHealth([
			node(1, { isControllerNode: true, neighbors: [2] }),
			node(2, { lwr: route([], -90, [], 3), neighbors: [] }),
		])
		expect(h.nodes.size).toBeGreaterThan(0)
		const none = visibleHealth(h, [], new Set())
		expect(none.nodes.size).toBe(0)
		expect(none.hops).toEqual([])
		expect(none.oneWay).toEqual([])
	})

	it('battery tag levels and report ages', () => {
		expect([90, 30, 11, 10, 0, null].map(batteryLevelClass)).toEqual([
			'ok',
			'warn',
			'warn',
			'bad',
			'bad',
			null,
		])
		const now = 1760000000000
		expect(
			[
				now - 30e3,
				now - 20 * 60e3,
				now - 3 * 3600e3,
				now - 3 * 86400e3,
				null,
			].map((t) => agoLabel(t, now)),
		).toEqual(['just now', '20 min ago', '3 h ago', '3 days ago', 'never'])
	})

	it('lays unplaced nodes out in a grid along the bottom, around placed ones', () => {
		const nodes = [
			{ id: 9, name: 'b', loc: 'Den' },
			{ id: 5, name: 'a', loc: 'Den' },
			{ id: 7, name: 'z', loc: 'Attic' },
		]
		// 1600 px wide: 16 cells of 100 px, bottom row at y = 950
		const out = gridPlacements(nodes, [], 1600, 1000)
		expect(out).toEqual([
			{ id: 7, x: 50, y: 950 },
			{ id: 5, x: 150, y: 950 },
			{ id: 9, x: 250, y: 950 },
		])
		// a placed node in the first cell pushes the grid along
		const around = gridPlacements(nodes, [[60, 940]], 1600, 1000)
		expect(around.map((p) => p.x)).toEqual([150, 250, 350])
		// more nodes than cells: the grid gets finer, still on the canvas
		const many = Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }))
		const fit = gridPlacements(many, [], 400, 100)
		expect(new Set(fit.map((p) => `${p.x},${p.y}`)).size).toBe(100)
		expect(
			fit.every((p) => p.x >= 0 && p.x <= 400 && p.y >= 0 && p.y <= 100),
		).toBe(true)
		// the controller goes in the middle, the rest along the bottom
		const withHub = gridPlacements(
			[...nodes, { id: 1, name: 'hub', isControllerNode: true }],
			[],
			1600,
			1000,
		)
		expect(withHub).toEqual([{ id: 1, x: 800, y: 500 }, ...out])
	})
})

describe('hopLevel', () => {
	it('rates a hop at the edges of the weak and very weak bands', () => {
		expect(hopLevel(-84)).toBe(null)
		expect(hopLevel(-85)).toBe('warn')
		expect(hopLevel(-94)).toBe('warn')
		expect(hopLevel(-95)).toBe('bad')
		expect(hopLevel(null)).toBe(null)
	})

	it('rates no signal as very weak and a saturated receiver as fine', () => {
		expect(hopLevel(RssiError.NoSignalDetected)).toBe('bad')
		expect(hopLevel(RssiError.ReceiverSaturated)).toBe(null)
	})
})
