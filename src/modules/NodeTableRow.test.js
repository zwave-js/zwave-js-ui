import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope, ref, watchEffect } from 'vue'
import { createTableRows, lwrDataRate, toNode } from './NodeTableRow.js'

describe('NodeTableRow', () => {
	let useBaseStore
	let store
	let scope
	let sortKeys
	let groupKeys
	let toTableRow

	/** Runs `fn` as an effect and returns a function that counts its runs */
	const countRuns = (fn) => {
		let runs = 0
		scope.run(() =>
			watchEffect(
				() => {
					runs++
					fn()
				},
				{ flush: 'sync' },
			),
		)
		return () => runs
	}

	const sendFrame = (nodeId, lastActive, lwr) =>
		store.setStatistics({
			nodeId,
			lastActive,
			statistics: { commandsTX: 0, commandsRX: lastActive, lwr },
			// the backend sends new objects for these, even without a change
			bgRssi: { timestamp: 1 },
			applicationRoute: { repeaters: [], routeSpeed: 3 },
		})

	beforeAll(async () => {
		// the store reads these when it is imported
		vi.stubGlobal('localStorage', { getItem: () => null })
		vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
		useBaseStore = (await import('../stores/base.js')).default
	})

	afterAll(() => {
		vi.unstubAllGlobals()
	})

	beforeEach(() => {
		setActivePinia(createPinia())
		scope = effectScope()
		sortKeys = ref(['id'])
		groupKeys = ref([])
		toTableRow = createTableRows(() => ({
			sortBy: sortKeys.value.map((key) => ({ key })),
			groupBy: groupKeys.value.map((key) => ({ key })),
		}))
		store = useBaseStore()
		store.initNodes([
			{ id: 2, name: 'Lamp' },
			{ id: 3, name: 'Plug' },
		])
	})

	afterEach(() => {
		scope.stop()
	})

	describe('#createTableRows', () => {
		it('keeps copies of all rows valid when a statistics frame arrives', () => {
			// Vuetify copies every item like this before it sorts
			const runs = countRuns(() =>
				store.nodes.map((node) => ({ ...toTableRow(node) })),
			)
			// the first frame also adds new properties to the node
			sendFrame(2, 1)
			sendFrame(2, 2)
			sendFrame(3, 3)
			expect(runs()).toBe(1)

			store.updateNode({ id: 2, name: 'Desk lamp' }, true)
			expect(runs()).toBe(1)
		})

		it('copies the value of a sort key, so a hidden column still sorts the table', () => {
			const copies = []
			countRuns(() => copies.push({ ...toTableRow(store.getNode(2)) }))

			sortKeys.value = ['lastActive']
			sendFrame(2, 5)
			sendFrame(2, 6)
			expect(copies).toEqual([
				{ id: 2 },
				{},
				{ lastActive: 5 },
				{ lastActive: 6 },
			])
		})

		it('copies the value of a group key, so a hidden column still orders the groups', () => {
			groupKeys.value = ['name']

			expect({ ...toTableRow(store.getNode(2)) }).toEqual({
				id: 2,
				name: 'Lamp',
			})
		})

		it('copies a row when the stored options contain the same sort key twice', () => {
			sortKeys.value = ['name', 'name']

			expect({ ...toTableRow(store.getNode(2)) }).toEqual({
				name: 'Lamp',
			})
		})

		it('passes lastActive and lastReceive of every frame to a cell that reads them', () => {
			const row = toTableRow(store.getNode(2))
			let seen
			countRuns(() => (seen = [row.lastActive, row.lastReceive]))

			// the first frame has no earlier counters to compare with
			sendFrame(2, 1)
			expect(seen).toEqual([1, undefined])
			sendFrame(2, 2)
			expect(seen).toEqual([2, 2])
			sendFrame(2, 3)
			expect(seen).toEqual([3, 3])
		})

		it('returns the same row for the same node, so the selection survives a new item list', () => {
			const row = toTableRow(store.getNode(2))
			expect(toTableRow(store.getNode(2))).toBe(row)
			expect(toTableRow(row)).toBe(row)
			expect(toTableRow(store.getNode(3))).not.toBe(row)
		})

		it('writes a property that is set on the row to the node in the store', () => {
			toTableRow(store.getNode(2)).loc = 'Kitchen'
			expect(store.getNode(2).loc).toBe('Kitchen')
		})
	})

	describe('#toNode', () => {
		it('returns the store node, so its JSON contains the statistics', () => {
			sendFrame(2, 1)
			const node = toNode(toTableRow(store.getNode(2)))
			expect(node).toBe(store.getNode(2))
			expect(JSON.parse(JSON.stringify(node))).toMatchObject({
				lastActive: 1,
				statistics: { commandsRX: 1 },
			})
		})
	})

	describe('#lwrDataRate', () => {
		it('updates readers only when a frame changes the data rate', () => {
			const rates = []
			countRuns(() => rates.push(lwrDataRate(store.getNode(2))))

			sendFrame(2, 1, { protocolDataRate: 3, rssi: -60 })
			sendFrame(2, 2, { protocolDataRate: 3, rssi: -75 })
			sendFrame(2, 3, { protocolDataRate: 2, rssi: -75 })
			expect(rates).toEqual([undefined, 3, 2])
		})
	})
})
