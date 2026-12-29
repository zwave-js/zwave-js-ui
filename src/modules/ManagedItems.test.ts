import { describe, it, expect } from 'vitest'
import { computed, reactive, ref } from 'vue'
import { useGroupedItems } from 'vuetify/lib/components/VDataTable/composables/group.js'
import { ManagedItems } from '../modules/ManagedItems.js'

class LocalStorageMock {
	items: Record<string, any> = {}
	isMocked = true

	getItem(key: string) {
		return this.items[key]
	}

	setItem(key: string, val: any) {
		this.items[key] = val
	}
}

const testItems = [
	{ id: 1, name: 'a', value: 'Abc', nested: { value: 'nestedValue1' } },
	{ id: 2, name: 'b', value: 'Xyz', nested: { value: 'nestedValue2' } },
	{ id: 3, name: 'a', value: 'Abc', nested: { value: 'nestedValue3' } },
	{ id: 4, name: 'c', value: 'Xyz', nested: { value: 'nestedValue4' } },
	{ id: 5, name: 'b', value: 'Abc', nested: { value: 'nestedValue5' } },
	{ id: 6, name: 'a', value: 'Xyz', nested: { value: 'nestedValue6' } },
]
const testPropDefs = {
	id: { type: 'number', label: 'ID', groupable: false },
	name: { type: 'string', label: 'Name' },
	value: { type: 'string', label: 'Value' },
	nestedValue: {
		type: 'string',
		label: 'Nested value',
		customValue: (item) => item.nested.value,
	},
}
const testItemHeaders = [
	{ key: 'id', title: 'ID', type: 'number', groupable: false },
	{ key: 'name', title: 'Name', type: 'string', groupable: true },
	{ key: 'value', title: 'Value', type: 'string', groupable: true },
	{
		key: 'nestedValue',
		title: 'Nested value',
		type: 'string',
		groupable: true,
		value: expect.any(Function),
	},
]
function getNewManagedTestItems() {
	return new ManagedItems(
		testItems,
		testPropDefs,
		new LocalStorageMock(),
		'test_',
	)
}

describe('ManagedItems', () => {
	describe('#constructor', () => {
		it('returns an initialized object', () => {
			const managedItems = getNewManagedTestItems()
			expect(Object.keys(managedItems).length).to.be.at.least(1)
		})
	})
	describe('#reset', () => {
		it('resets the filters', () => {
			const managedItems = getNewManagedTestItems()
			managedItems.filters = { name: { matches: 'b' } }
			managedItems.reset()
			expect(managedItems.filteredItems.length).to.eql(testItems.length)
		})
		it('resets the grouping', () => {
			const managedItems = getNewManagedTestItems()
			managedItems.groupBy = ['value']
			managedItems.reset()
			expect(managedItems.groupBy).to.eql([])
		})
		it('resets the selections', () => {
			const managedItems = getNewManagedTestItems()
			managedItems.selected = [testItems[0], testItems[2]]
			managedItems.reset()
			expect(managedItems.selected).to.eql([])
		})
		it('resets the table columns', () => {
			const managedItems = getNewManagedTestItems()
			managedItems.tableColumns = ['id', 'value']
			managedItems.reset()
			expect(managedItems.tableHeaders).toEqual(testItemHeaders)
		})
		it('resets the table items per page', () => {
			const managedItems = getNewManagedTestItems()
			managedItems.tableOptions.itemsPerPage = 100
			managedItems.reset()
			expect(managedItems.tableOptions.itemsPerPage).to.eql(10)
		})
		it('resets the table page', () => {
			const managedItems = getNewManagedTestItems()
			managedItems.tableOptions.itemsPerPage = 100
			managedItems.reset()
			expect(managedItems.tableOptions.itemsPerPage).to.eql(10)
		})
		it('resets the table sorting', () => {
			const managedItems = getNewManagedTestItems()
			managedItems.tableOptions.sortBy = [{ key: 'value' }]
			managedItems.reset()
			expect(managedItems.tableOptions.sortBy).to.eql([
				{ key: 'id', order: 'asc' },
			])
		})
	})
	describe('#setFilterToSelected', () => {
		it('filters by selected items (filter was empty)', () => {
			const managedItems = getNewManagedTestItems()
			// Ensure pre-conditions:
			expect(managedItems.selected).to.be.eql([])
			expect(managedItems.filteredItems.length).to.be.eql(
				managedItems.items.length,
			)
			const itemsToBeSelected = [{ id: 1 }, { id: 3 }]
			managedItems.selected = itemsToBeSelected
			expect(managedItems.selected).to.eql(itemsToBeSelected)
			// Execute function to be tested:
			managedItems.setFilterToSelected()
			// Ensure post-conditions:
			expect(managedItems.filteredItems.length).to.eql(
				itemsToBeSelected.length,
			)
			expect(managedItems.filteredItems[0].id).to.eql(
				itemsToBeSelected[0].id,
			)
			expect(managedItems.filteredItems[1].id).to.eql(
				itemsToBeSelected[1].id,
			)
		})
	})
	describe('#getPropValues', () => {
		it('returns a sorted list of unique values for a property', () => {
			const managedItems = getNewManagedTestItems()
			expect(managedItems.getPropValues('name')).to.eql(['a', 'b', 'c'])
		})
		it('only returns values of items matching the other filters', () => {
			const managedItems = getNewManagedTestItems()
			managedItems.filters = { value: { values: ['Xyz'] } }
			expect(managedItems.getPropValues('name')).to.eql(['a', 'b', 'c'])
			managedItems.filters = { name: { values: ['a'] } }
			expect(managedItems.getPropValues('id')).to.eql([1, 3, 6])
			managedItems.filters = {
				name: { values: ['a', 'b'] },
				value: { values: ['Abc'] },
			}
			expect(managedItems.getPropValues('id')).to.eql([1, 3, 5])
		})
		it('ignores the filter on the property itself', () => {
			const managedItems = getNewManagedTestItems()
			managedItems.filters = {
				name: { values: ['a'] },
				value: { values: ['Abc'] },
			}
			expect(managedItems.getPropValues('name')).to.eql(['a', 'b'])
			expect(managedItems.getPropValues('value')).to.eql(['Abc', 'Xyz'])
		})
	})
	describe('#propValues', () => {
		it('returns a sorted list of unique values for each property', () => {
			const managedItems = getNewManagedTestItems()
			expect(managedItems.propValues).to.eql({
				id: [1, 2, 3, 4, 5, 6],
				name: ['a', 'b', 'c'],
				value: ['Abc', 'Xyz'],
				nestedValue: [
					'nestedValue1',
					'nestedValue2',
					'nestedValue3',
					'nestedValue4',
					'nestedValue5',
					'nestedValue6',
				],
			})
		})
	})
	describe('#filteredItems', () => {
		it('returns the filtered items', () => {
			const managedItems = getNewManagedTestItems()
			expect(managedItems.filteredItems.length).to.eql(testItems.length)
			managedItems.filters = { name: { match: 'b' } }
			expect(managedItems.filteredItems.length).to.eql(2)
			expect(managedItems.filteredItems[0].id).to.eql(2)
			expect(managedItems.filteredItems[1].id).to.eql(5)
		})
	})
	describe('#allTableHeaders', () => {
		it('returns table headers using defaults', () => {
			const managedItems = new ManagedItems(
				testItems,
				{ id: {} },
				new LocalStorageMock(),
				'test_',
			)
			expect(managedItems.allTableHeaders).to.be.eql([
				{ title: 'id', type: 'string', key: 'id', groupable: true },
			])
		})
		it('returns table headers using given values', () => {
			const managedItems = getNewManagedTestItems()
			expect(managedItems.allTableHeaders).toEqual(testItemHeaders)
		})
		it('returns a header whose value function returns the custom value of an item', () => {
			const managedItems = getNewManagedTestItems()
			const header = managedItems.allTableHeaders.find(
				(h) => h.key === 'nestedValue',
			)
			expect(header.value(testItems[0])).toBe('nestedValue1')
		})
	})
	describe('#tableHeaders', () => {
		it('returns the active table headers', () => {
			const managedItems = getNewManagedTestItems()
			managedItems.tableColumns = [
				{ name: 'id', visible: true },
				{ name: 'value', visible: true },
				{ name: 'info', visible: false },
			]
			expect(managedItems.tableHeaders).to.eql([
				{ key: 'id', title: 'ID', type: 'number', groupable: false },
				{
					key: 'value',
					title: 'Value',
					type: 'string',
					groupable: true,
				},
			])
		})
	})
	describe('#getTableItem', () => {
		const items = [
			{ id: 1, stats: { rate: '9.6k' } },
			{ id: 2 },
			{ id: 3, stats: { rate: '40k' } },
			{ id: 4, stats: { rate: '9.6k' } },
		]
		const createManagedItems = () =>
			new ManagedItems(
				items,
				{
					id: { type: 'number' },
					rate: {
						label: 'Rate',
						groupValue: (item) => item.stats?.rate ?? '-',
						customValue: (item) => item.stats?.rate,
					},
				},
				new LocalStorageMock(),
			)

		it('makes the data table show one group per value of a computed column, also for items without a value', () => {
			const managedItems = createManagedItems()
			managedItems.groupBy = [{ key: 'rate' }]
			const { flatItems } = useGroupedItems(
				ref(
					items.map((item) => ({
						raw: managedItems.getTableItem(item),
					})),
				),
				ref(managedItems.groupBy),
				ref(new Set()),
				false,
			)
			expect(
				flatItems.value.map((group) => [
					managedItems.groupValue(group.value),
					group.items?.map((item) => item.raw.id),
				]),
			).toEqual([
				['Rate: 9.6k', [1, 4]],
				['Rate: -', [2]],
				['Rate: 40k', [3]],
			])
		})
		it('moves an item to another group when its computed value changes, without replacing the table item', () => {
			const [item] = reactive([{ id: 1, stats: { rate: '9.6k' } }])
			const managedItems = createManagedItems()
			const tableItem = managedItems.getTableItem(item)
			const { flatItems } = useGroupedItems(
				computed(() => [{ raw: managedItems.getTableItem(item) }]),
				ref([{ key: 'rate' }]),
				ref(new Set()),
				false,
			)
			expect(flatItems.value[0].value).toBe('9.6k')

			item.stats = { rate: '40k' }
			expect(flatItems.value[0].value).toBe('40k')
			expect(managedItems.getTableItem(item)).toBe(tableItem)
		})
		it('keeps the group value out of the keys and the JSON of the table item', () => {
			const tableItem = createManagedItems().getTableItem(items[0])
			expect(tableItem.rate).toBe('9.6k')
			expect(Object.keys(tableItem)).toEqual(['id', 'stats'])
			expect(JSON.stringify(tableItem)).toBe(JSON.stringify(items[0]))
		})
	})
	describe('#groupByTitle', () => {
		it('returns the group by title from the propDef name by default', () => {
			const managedItems = new ManagedItems(
				testItems,
				{ id: {} },
				new LocalStorageMock(),
				'test_',
			)
			managedItems.groupBy = [{ key: 'value' }]
			expect(managedItems.groupByTitle).to.eql('value')
		})
		it('returns the group by title from a given propDef label', () => {
			const managedItems = getNewManagedTestItems()
			managedItems.groupBy = [{ key: 'value' }]
			expect(managedItems.groupByTitle).to.eql('Value')
		})
	})
})
