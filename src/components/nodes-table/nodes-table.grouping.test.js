import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest'
import { ref } from 'vue'
import { useGroupedItems } from 'vuetify/lib/components/VDataTable/composables/group.js'
import { sortItems } from 'vuetify/lib/components/VDataTable/composables/sort.js'
import { ManagedItems } from '../../modules/ManagedItems.js'

// vuedraggable needs a DOM as soon as it is imported
vi.mock('vuedraggable', () => ({ default: {} }))

describe('nodes table groups', () => {
	let managedNodes

	beforeAll(async () => {
		// the store reads these when it is imported
		vi.stubGlobal('localStorage', { getItem: () => null })
		vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
		const { default: nodesTable } = await import('./nodes-table.js')
		managedNodes = new ManagedItems(
			[],
			nodesTable.data.call(nodesTable.methods).nodesProps,
			{ getItem: () => undefined, setItem: () => {} },
		)
	})

	afterAll(() => {
		vi.unstubAllGlobals()
	})

	const headerOf = (key) =>
		managedNodes.tableHeaders.find((h) => h.key === key)

	/** Sorts and groups the nodes like the data table */
	const groupedIds = (nodes, sortBy) => {
		managedNodes.tableOptions.sortBy = [sortBy]
		const groupBy = managedNodes.tableGroupBy
		const { key } = groupBy[0]
		const sorted = sortItems(
			nodes.map((node) => ({ raw: managedNodes.getTableItem(node) })),
			[...groupBy, sortBy],
			'en',
			{
				transform: (item) => item.raw,
				sortRawFunctions: { [key]: headerOf(key)?.sortRaw },
			},
		)
		const { flatItems } = useGroupedItems(
			ref(sorted),
			ref(groupBy),
			ref(new Set()),
			false,
		)
		return flatItems.value.map((group) => [
			group.value,
			group.items.map((item) => item.raw.id),
		])
	}

	describe('by speed', () => {
		beforeEach(() => {
			managedNodes.groupBy = [{ key: 'lwrSpeed' }]
		})

		const nodes = [
			{ id: 1 },
			{ id: 2, statistics: { lwr: { protocolDataRate: 2 } } }, // 40k
			{ id: 3, statistics: { lwr: { protocolDataRate: 4 } } }, // 100k LR
			{ id: 4, statistics: { lwr: { protocolDataRate: 1 } } }, // 9.6k
			{ id: 5, statistics: { lwr: { protocolDataRate: 3 } } }, // 100k
			{ id: 6, statistics: { lwr: { protocolDataRate: 2 } } }, // 40k
		]

		it('orders speed groups from 100k LR over 100k, 40k and 9.6k to none when the table is sorted by ID', () => {
			const groups = (ids) => [
				['100k LR', [3]],
				['100k', [5]],
				['40k', ids],
				['9.6k', [4]],
				['-', [1]],
			]
			expect(groupedIds(nodes, { key: 'id', order: 'asc' })).toEqual(
				groups([2, 6]),
			)
			expect(groupedIds(nodes, { key: 'id', order: 'desc' })).toEqual(
				groups([6, 2]),
			)
		})

		it('keeps the order of the speed groups when the "Speed" column is hidden', () => {
			const { tableColumns } = managedNodes
			const sortBy = { key: 'id', order: 'asc' }
			const groups = groupedIds(nodes, sortBy)
			managedNodes.tableColumns = tableColumns.map((column) => ({
				...column,
				visible: column.name !== 'lwrSpeed',
			}))
			try {
				expect(groupedIds(nodes, sortBy)).toEqual(groups)
				const header = headerOf('lwrSpeed')
				expect(header.headerProps.class).toBe('d-none')
				expect(header.cellProps.class).toBe('d-none')
				// Search must not match the hidden value
				expect(header.value(nodes[1])).toBeUndefined()

				managedNodes.groupBy = []
				expect(headerOf('lwrSpeed')).toBeUndefined()
			} finally {
				managedNodes.tableColumns = tableColumns
			}
		})

		it('orders speed groups from none over 9.6k, 40k and 100k to 100k LR when the table is sorted by speed ascending', () => {
			expect(
				groupedIds(nodes, { key: 'lwrSpeed', order: 'asc' }),
			).toEqual([
				['-', [1]],
				['9.6k', [4]],
				['40k', [2, 6]],
				['100k', [5]],
				['100k LR', [3]],
			])
		})

		it('orders speed groups from 100k LR over 100k, 40k and 9.6k to none when the table is sorted by speed descending', () => {
			expect(
				groupedIds(nodes, { key: 'lwrSpeed', order: 'desc' }),
			).toEqual([
				['100k LR', [3]],
				['100k', [5]],
				['40k', [2, 6]],
				['9.6k', [4]],
				['-', [1]],
			])
		})
	})
})
