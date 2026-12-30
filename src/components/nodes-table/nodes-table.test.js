import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { sortItems } from 'vuetify/lib/components/VDataTable/composables/sort.js'
import { ManagedItems } from '../../modules/ManagedItems.js'

// vuedraggable needs a DOM as soon as it is imported
vi.mock('vuedraggable', () => ({ default: {} }))

describe('nodes table', () => {
	let nodesTable

	beforeAll(async () => {
		// the store reads these when it is imported
		vi.stubGlobal('localStorage', { getItem: () => null })
		vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
		nodesTable = (await import('./nodes-table.js')).default
	})

	afterAll(() => {
		vi.unstubAllGlobals()
	})

	const createManagedNodes = (nodes) =>
		new ManagedItems(
			nodes,
			nodesTable.data.call(nodesTable.methods).nodesProps,
			{ getItem: () => undefined, setItem: () => {} },
		)

	/** Sorts the nodes like the data table and returns their IDs */
	const sortedIds = (nodes, key, order) => {
		const managedNodes = createManagedNodes(nodes)
		managedNodes.tableOptions.sortBy = [{ key, order }]
		const { sortRaw } = managedNodes.tableHeaders.find((h) => h.key === key)
		return sortItems(
			nodes.map((raw) => ({ raw })),
			managedNodes.tableOptions.sortBy,
			'en',
			{
				transform: (item) => item.raw,
				sortRawFunctions: { [key]: sortRaw },
			},
		).map((item) => item.raw.id)
	}

	describe('sort by speed', () => {
		const nodes = [
			{ id: 2, statistics: { lwr: { protocolDataRate: 3 } } }, // 100k
			{ id: 3 },
			{ id: 4, statistics: { lwr: { protocolDataRate: 4 } } }, // 100k LR
			{ id: 5, statistics: { lwr: { protocolDataRate: 1 } } }, // 9.6k
			{ id: 6, statistics: { lwr: { protocolDataRate: 2 } } }, // 40k
		]

		it('orders nodes by data rate from none over 9.6k, 40k and 100k to 100k LR when ascending', () => {
			expect(sortedIds(nodes, 'lwrSpeed', 'asc')).toEqual([3, 5, 6, 2, 4])
		})

		it('orders nodes by data rate from 100k LR over 100k, 40k and 9.6k to none when descending', () => {
			expect(sortedIds(nodes, 'lwrSpeed', 'desc')).toEqual([
				4, 2, 6, 5, 3,
			])
		})
	})

	describe('sort by power', () => {
		const nodes = [
			{ id: 2, minBatteryLevel: 100 },
			{ id: 3, isListening: true },
			{ id: 4 },
			{ id: 5, minBatteryLevel: 20 },
		]

		it('puts an unknown battery level first and mains-powered nodes last when ascending', () => {
			expect(sortedIds(nodes, 'minBatteryLevel', 'asc')).toEqual([
				4, 5, 2, 3,
			])
		})

		it('puts mains-powered nodes first and an unknown battery level last when descending', () => {
			expect(sortedIds(nodes, 'minBatteryLevel', 'desc')).toEqual([
				3, 2, 5, 4,
			])
		})
	})
})
