import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

describe('base store', () => {
	let useBaseStore

	beforeAll(async () => {
		// the store reads these when it is imported
		vi.stubGlobal('localStorage', { getItem: () => null })
		vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
		useBaseStore = (await import('./base.js')).default
	})

	afterAll(() => {
		vi.unstubAllGlobals()
	})

	beforeEach(() => {
		setActivePinia(createPinia())
	})

	it('labels a blank-named node with its ID, without the location', () => {
		const store = useBaseStore()
		store.updateNode({ id: 5, name: '\0', loc: 'Kitchen' })
		expect(store.getNode(5)._name).toBe('NodeID 5')
	})

	describe('background RSSI points', () => {
		const HOUR = 60 * 60 * 1000
		let store

		beforeEach(() => {
			store = useBaseStore()
		})

		function initController(bgRSSIPoints) {
			store.updateNode({ id: 1, isControllerNode: true, bgRSSIPoints })
		}

		function receiveStatistics(timestamp) {
			store.setStatistics({
				nodeId: 1,
				statistics: { messagesTX: 1, messagesRX: 1 },
				lastActive: timestamp,
				bgRssi: { timestamp },
			})
		}

		function timestamps() {
			return store.getNode(1).bgRSSIPoints.map((p) => p.timestamp)
		}

		it('adds one point per measurement when several statistics updates repeat it', () => {
			initController()
			for (const timestamp of [1000, 1000, 1000, 31000, 31000]) {
				receiveStatistics(timestamp)
			}

			expect(timestamps()).toEqual([1000, 31000])
		})

		it('adds no point when an update repeats the last measurement of the initial state', () => {
			initController([{ timestamp: 1000 }])
			receiveStatistics(1000)

			expect(timestamps()).toEqual([1000])
		})

		it('removes every point older than 3 hours when a new measurement arrives', () => {
			initController()
			receiveStatistics(0)
			receiveStatistics(HOUR)
			receiveStatistics(2 * HOUR)

			// The point from hour 2 is exactly 3 hours old now
			receiveStatistics(5 * HOUR)
			expect(timestamps()).toEqual([2 * HOUR, 5 * HOUR])

			// Skip measurements for longer than the whole time span
			receiveStatistics(24 * HOUR)
			expect(timestamps()).toEqual([24 * HOUR])
		})
	})
})
