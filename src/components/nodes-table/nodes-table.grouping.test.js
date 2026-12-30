import {
	mdiBattery,
	mdiBattery20,
	mdiBattery50,
	mdiBattery80,
	mdiBatteryAlertVariantOutline,
	mdiBatteryUnknown,
	mdiPowerPlug,
} from '@mdi/js'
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
	let context

	beforeAll(async () => {
		// the store reads these when it is imported
		vi.stubGlobal('localStorage', { getItem: () => null })
		vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
		const { default: nodesTable } = await import('./nodes-table.js')
		context = {
			...nodesTable.methods,
			currentTheme: { success: 'green', warning: 'orange', error: 'red' },
		}
		managedNodes = new ManagedItems(
			[],
			nodesTable.data.call(context).nodesProps,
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

	describe('by power', () => {
		beforeEach(() => {
			managedNodes.groupBy = [{ key: 'minBatteryLevel' }]
		})

		const unsortedNodes = [
			{ id: 1, minBatteryLevel: 65 },
			{ id: 2 },
			{ id: 3, minBatteryLevel: 0 },
			{ id: 4, minBatteryLevel: 100 },
			{ id: 5, minBatteryLevel: 20 },
			{ id: 6, isListening: true },
			{ id: 7, minBatteryLevel: 42 },
			{ id: 8, minBatteryLevel: 80 },
		]

		it('shows one group per battery range, one for mains-powered nodes and one for unknown levels', () => {
			const levels = [
				0,
				10,
				11,
				30,
				31,
				70,
				71,
				90,
				91,
				100,
				undefined,
				null,
			]
			const nodes = [
				...levels.map((minBatteryLevel) => ({ minBatteryLevel })),
				{ isListening: true },
				{ isListening: true, minBatteryLevel: 50 },
			]
			const { flatItems } = useGroupedItems(
				ref(
					nodes.map((node) => ({
						raw: managedNodes.getTableItem(node),
					})),
				),
				ref(managedNodes.groupBy),
				ref(new Set()),
				false,
			)
			expect(
				flatItems.value.map((group) => [
					managedNodes.groupValue(group.value),
					group.items?.map(
						(item) =>
							managedNodes.getItem(item.raw).minBatteryLevel,
					),
				]),
			).toEqual([
				['Power: 0–10%', [0, 10]],
				['Power: 11–30%', [11, 30]],
				['Power: 31–70%', [31, 70]],
				['Power: 71–90%', [71, 90]],
				['Power: 91–100%', [91, 100]],
				['Power: Battery level unknown', [undefined, null]],
				['Power: Mains-powered', [undefined, 50]],
			])
		})

		it('orders power groups from mains-powered over 91–100% and 0–10% to unknown when the table is sorted by ID', () => {
			const groups = (ids) => [
				['Mains-powered', [6]],
				['91–100%', [4]],
				['71–90%', [8]],
				['31–70%', ids],
				['11–30%', [5]],
				['0–10%', [3]],
				['Battery level unknown', [2]],
			]
			expect(
				groupedIds(unsortedNodes, { key: 'id', order: 'asc' }),
			).toEqual(groups([1, 7]))
			expect(
				groupedIds(unsortedNodes, { key: 'id', order: 'desc' }),
			).toEqual(groups([7, 1]))
		})

		it('orders power groups from unknown over 0–10% and 91–100% to mains-powered when the table is sorted by power ascending', () => {
			expect(
				groupedIds(unsortedNodes, {
					key: 'minBatteryLevel',
					order: 'asc',
				}),
			).toEqual([
				['Battery level unknown', [2]],
				['0–10%', [3]],
				['11–30%', [5]],
				['31–70%', [7, 1]],
				['71–90%', [8]],
				['91–100%', [4]],
				['Mains-powered', [6]],
			])
		})

		it('orders power groups from mains-powered over 91–100% and 0–10% to unknown when the table is sorted by power descending', () => {
			expect(
				groupedIds(unsortedNodes, {
					key: 'minBatteryLevel',
					order: 'desc',
				}),
			).toEqual([
				['Mains-powered', [6]],
				['91–100%', [4]],
				['71–90%', [8]],
				['31–70%', [1, 7]],
				['11–30%', [5]],
				['0–10%', [3]],
				['Battery level unknown', [2]],
			])
		})

		it('shows the icon of the power cell in the header of each power group', () => {
			const nodes = [
				...[5, 20, 50, 80, 100, undefined].map((minBatteryLevel) => ({
					minBatteryLevel,
				})),
				{ isListening: true },
			]
			const icons = nodes.map((node) => {
				const group = {
					key: 'minBatteryLevel',
					value: managedNodes.getTableItem(node).minBatteryLevel,
				}
				const { icon, iconStyle } = context.groupIcon(group)
				const cell = managedNodes.richValue(node, 'minBatteryLevel')
				expect([icon, iconStyle]).toEqual([cell.icon, cell.iconStyle])
				return icon
			})
			expect(icons).toEqual([
				mdiBatteryAlertVariantOutline,
				mdiBattery20,
				mdiBattery50,
				mdiBattery80,
				mdiBattery,
				mdiBatteryUnknown,
				mdiPowerPlug,
			])
		})

		it('shows no icon in the header of other groups', () => {
			expect(
				context.groupIcon({ key: 'lwrSpeed', value: '100k' }),
			).toBeUndefined()
		})

		it('sorts table items of the same battery range by their exact level', () => {
			managedNodes.tableOptions.sortBy = [
				{ key: 'minBatteryLevel', order: 'asc' },
			]
			const { sortRaw } = headerOf('minBatteryLevel')
			const [unknown, low, high] = [undefined, 40, 60].map(
				(minBatteryLevel) =>
					managedNodes.getTableItem({ minBatteryLevel }),
			)
			expect(sortRaw(low, high)).toBeLessThan(0)
			expect(sortRaw(high, low)).toBeGreaterThan(0)
			expect(sortRaw(unknown, low)).toBeLessThan(0)
		})

		it('shows and searches the exact battery level of a table item', () => {
			const tableItem = managedNodes.getTableItem({ minBatteryLevel: 42 })
			expect(
				managedNodes.richValue(tableItem, 'minBatteryLevel')
					.displayValue,
			).toBe('42%')
			expect(headerOf('minBatteryLevel').value(tableItem)).toBe(42)
		})

		it('shows the unknown battery icon for a table item without a battery level', () => {
			const cell = managedNodes.richValue(
				managedNodes.getTableItem({ id: 5 }),
				'minBatteryLevel',
			)
			expect(cell.icon).toBe(mdiBatteryUnknown)
			expect(cell.displayValue).toBe('')
		})
	})
})
