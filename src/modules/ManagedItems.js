import { markRaw } from 'vue'
import { NodeCollection } from './NodeCollection'
import { ColumnFilterHelper } from './ColumnFilterHelper'
import { Settings } from './Settings'

/** Key that returns the managed item behind a table item */
const ITEM = Symbol('item')

/**
 * Represents a collection of items that can be filtered, grouped, selected, sorted with persisted settings
 */
export class ManagedItems {
	/**
	 *
	 * @param {Array} items Items to be managed
	 * @param {Object} propDefs Definition of item properties to be available for management
	 * @param {String} storePrefix Use local storage to store the settings of managed properties with the given prefix
	 */
	constructor(items, propDefs, store, storePrefix = 'items_') {
		this.settings = new Settings(store)
		this.doStore = !!storePrefix
		this.storePrefix = storePrefix || ''
		this.propDefs = propDefs
		this.items = items
		// The table tracks selected and expanded rows by object, so each item
		// must keep the same table item. The WeakMap frees a table item together
		// with its item.
		this._tableItems = markRaw(new WeakMap())
		this.initialize()
	}

	/**
	 * Load values from settings store or set to initial values
	 */
	initialize() {
		this._tableOptions =
			this.tableOptions === undefined
				? this.loadSetting('tableOptions', this.initialTableOptions)
				: this.tableOptions
		this._columns =
			this.tableColumns === undefined
				? this.loadSetting('tableColumns', this.initialTableColumns)
				: this.tableColumns
		this._filters =
			this.filters === undefined
				? this.loadSetting('filters', this.initialFilters)
				: this.filters

		// sometimes columns are updated in new releases, this allows us to show them
		if (!this.loadSetting('cleared4', false)) {
			this._filters = this.initialFilters
			this._columns = this.initialTableColumns
			this.storeSetting('cleared4', true)
		}

		this._selected = this.initialSelected

		// fix possible inconsistence from localstorage
		for (const p in this.filters) {
			if (!this.propDefs[p]) {
				delete this.filters[p]
			}
		}

		this.tableColumns = this.tableColumns.filter(
			(t) => !!this.propDefs[t.name],
		)
	}

	/**
	 * Reset all settings
	 */
	reset() {
		this.tableOptions = this.initialTableOptions
		this.tableColumns = this.initialTableColumns
		this.filters = this.initialFilters
		this.selected = this.initialSelected
	}

	// Item handling

	/**
	 * Get all managed items
	 */
	get items() {
		return this._items
	}

	/**
	 * Set managed items
	 * @param {Array} items Items to be managed
	 */
	set items(items) {
		this._items = items
	}

	/**
	 * Get a property value of an item respecting a possibly defined customValue function and a default value (if undefined)
	 */
	getPropValue(item, propName, defaultValue) {
		let customValue = this.propDefs[propName].customValue
		let value =
			typeof customValue === 'function'
				? customValue(item)
				: item[propName]
		if (defaultValue !== undefined && value === undefined) {
			value = defaultValue
		}
		return value
	}

	/**
	 * Get all property values from the items matching every active filter
	 * except the one on this property, so its other values stay selectable
	 */
	getPropValues(propName) {
		const uniqueMap = {}

		const undefinedPlaceholder =
			this.propDefs[propName].undefinedPlaceholder

		const { [propName]: ownFilter, ...otherFilters } = this.filters ?? {}

		this._filterItems(otherFilters).forEach((item) => {
			const value = this.getPropValue(item, propName)
			if (value !== undefined && value !== null) {
				uniqueMap[value] = uniqueMap[value] ?? value
			} else if (undefinedPlaceholder) {
				uniqueMap[undefinedPlaceholder] = undefinedPlaceholder
			}
		})
		return Object.keys(uniqueMap)
			.sort()
			.map((key) => uniqueMap[key])
	}

	/**
	 * Get values of all item properties
	 */
	get propValues() {
		const values = {}
		Object.keys(this.propDefs).forEach((propName) => {
			values[propName] = this.getPropValues(propName)
		})
		return values
	}

	/**
	 * Get filtered items
	 */
	get filteredItems() {
		return this._filterItems(this.filters)
	}

	/**
	 * Internal function to get the items matching the given filters
	 */
	_filterItems(filters) {
		return ColumnFilterHelper.filterByFilterSpec(
			new NodeCollection(this.items, this.propDefs),
			this.allTableHeaders,
			filters,
		).nodes // TODO: nodes should be items
	}

	// Setting storage methods

	/**
	 * Load a key from the settings store
	 * @param {String} key Key to be loaded from the settings store
	 * @param {Any} defaultVal Default value if key is not in settings store
	 */
	loadSetting(key, defaultVal) {
		return this.settings.load(this.storePrefix + key, defaultVal)
	}

	/**
	 * Key/value to be stored to the settings store
	 * @param {String} key Key to be stored
	 * @param {Any} val Value to be stored
	 */
	storeSetting(key, val) {
		if (this.doStore) {
			this.settings.store(this.storePrefix + key, val)
		}
	}

	// Table columns handling

	/**
	 * Internal function to get a table header definition for a specific column name
	 */
	_getTableHeaderForColumn(colName) {
		const propDef = this.propDefs[colName]
		const header = {
			key: colName,
			title: propDef.label === undefined ? colName : propDef.label,
			type: propDef.type === undefined ? 'string' : propDef.type,
			groupable:
				propDef.groupable === undefined ? true : !!propDef.groupable,
		}

		if (
			propDef.sortable !== false &&
			typeof propDef.customSort === 'function'
		) {
			header.sortRaw = (...tableItems) => {
				const [a, b] = tableItems.map((item) => this.getItem(item))
				if (this.usesGroupSort(colName)) return propDef.groupSort(a, b)
				const sortIng = this.tableOptions.sortBy.find(
					(s) => s.key === colName,
				)
				const sortDesc = sortIng?.order === 'desc'
				// customSort must return the ascending order, because the
				// table already swaps a and b for a descending sort
				return propDef.customSort(sortDesc, a, b)
			}
		}

		// NOTE: These extend the VDataTable headers:
		if (propDef.customGroupValue)
			header.customGroupValue = propDef.customGroupValue

		if (propDef.customValue)
			header.value = (item) => propDef.customValue(this.getItem(item))
		if (propDef.richValue) header.richValue = propDef.richValue
		return header
	}

	/**
	 * Get all table column headers
	 */
	get allTableHeaders() {
		return Object.keys(this.propDefs).reduce((headers, colName) => {
			headers.push(this._getTableHeaderForColumn(colName))
			return headers
		}, [])
	}

	/**
	 * Get visible table column headers, plus the header of a hidden column with
	 * sorted groups
	 */
	get tableHeaders() {
		return this.tableColumns.reduce((tableHeaders, column) => {
			if (column.visible) {
				tableHeaders.push(this._getTableHeaderForColumn(column.name))
			} else if (
				this.propDefs[column.name]?.groupSort &&
				this.isGroupBy(column.name)
			) {
				// The table can only sort the groups when it gets the header
				tableHeaders.push({
					...this._getTableHeaderForColumn(column.name),
					// Search must not match the hidden values
					value: () => undefined,
					headerProps: { class: 'd-none' },
					cellProps: { class: 'd-none' },
				})
			}
			return tableHeaders
		}, [])
	}

	/**
	 * Get initial table column list
	 */
	get initialTableColumns() {
		return Object.keys(this.propDefs).reduce((tableColumns, propName) => {
			tableColumns.push({
				name: propName,
				visible: true,
			})
			return tableColumns
		}, [])
	}

	/**
	 * Get the active table column list
	 */
	get tableColumns() {
		return this._columns
	}

	/**
	 * Set the list of table columns with visibility status
	 * @param {Array} tableColumns List of table columns to be set
	 */
	set tableColumns(tableColumns) {
		this._columns = tableColumns
		this.storeSetting('tableColumns', tableColumns)
	}

	// Filters handling

	/**
	 * Filter to selected items
	 */
	setFilterToSelected() {
		this.setPropFilter('id', {
			values: this.selected.map((item) => item.id),
		})
	}

	/**
	 * Get initial filters
	 */
	get initialFilters() {
		return this.allTableHeaders.reduce((values, h) => {
			values[h.key] = {}
			return values
		}, {})
	}

	/**
	 * Get all filters
	 */
	get filters() {
		return this._filters
	}

	/**
	 * Set all filters
	 * @param {Object} filters Filters to be set
	 */
	set filters(filters) {
		this._filters = filters
		this.storeSetting('filters', filters)
	}

	/**
	 * Get filter for property
	 * @param {String} propName Property name
	 */
	getPropFilter(propName) {
		return this.filters[propName]
	}

	/**
	 * Set filter for property
	 * @param {String} propName Property name
	 * @param {Object} filterDef Filter definition
	 */
	setPropFilter(propName, filterDef) {
		this.filters = this.filters ? this.filters : {}
		const undefinedPlaceholder =
			this.propDefs[propName].undefinedPlaceholder

		// when undefinedPlaceholder is set, we need to replace the filter value with undefined
		if (undefinedPlaceholder && filterDef?.values) {
			filterDef.values = filterDef.values.map((f) =>
				f === undefinedPlaceholder ? undefined : f,
			)
		}

		this.filters[propName] = filterDef
		this.storeSetting('filters', this.filters)
	}

	// GroupBy handling

	/**
	 * Get table group by value
	 */
	get groupBy() {
		return this.tableOptions.groupBy
	}

	/**
	 * Set the table group by value
	 * @param {Array} groupBy Group by value
	 */
	set groupBy(groupBy) {
		this.tableOptions = Object.assign(this.tableOptions, {
			groupBy: groupBy,
		})
	}

	/**
	 * Get the `group-by` value for the data table. It adds a sort order for
	 * groups that are sorted by the `groupSort` function of their column.
	 */
	get tableGroupBy() {
		return this.groupBy.map(({ key }) => ({
			key,
			order: this.usesGroupSort(key) ? 'asc' : false,
		}))
	}

	/**
	 * Are the groups of the given property sorted by its `groupSort` function?
	 * When the table is sorted by the same property, the groups follow that sort.
	 * @param {String} propName Property name
	 */
	usesGroupSort(propName) {
		return (
			typeof this.propDefs[propName]?.groupSort === 'function' &&
			this.isGroupBy(propName) &&
			!this.tableOptions.sortBy.some((s) => s.key === propName)
		)
	}

	/**
	 * Get the item to pass to the data table. The table groups by the plain
	 * property with the column name. For a column with a `groupValue` function,
	 * that property returns the result of the function. The same item always
	 * gets the same table item.
	 * @param {Object} item Managed item
	 */
	getTableItem(item) {
		if (!this._tableItems.has(item)) {
			const { propDefs } = this
			this._tableItems.set(
				item,
				// The proxy adds the group value without storing it on the item.
				// Reads return the current values and writes reach the item, which
				// a copy could not do.
				new Proxy(item, {
					get: (target, key) => {
						if (key === ITEM) return target
						return typeof propDefs[key]?.groupValue === 'function'
							? propDefs[key].groupValue(target)
							: target[key]
					},
				}),
			)
		}
		return this._tableItems.get(item)
	}

	/**
	 * Get the managed item behind a table item. Use it to read a property that
	 * has a `groupValue`, because the table item returns the group for it.
	 *
	 * Example for a node with a battery level of 42%:
	 *
	 *     tableItem.minBatteryLevel // "31–70%"
	 *     getItem(tableItem).minBatteryLevel // 42
	 *
	 * @param {Object} tableItem Table item or managed item
	 */
	getItem(tableItem) {
		return tableItem[ITEM] ?? tableItem
	}

	/**
	 * Get title for property group
	 * @param {String} groupValue Property group value
	 */
	get groupByTitle() {
		const groupKey = this.groupBy?.[0]?.key
		const propDef = this.propDefs[groupKey]
		return propDef !== undefined && propDef.label ? propDef.label : groupKey
	}

	/**
	 * Is the table grouped by given property?
	 * @param {String} propName Property name
	 */
	isGroupBy(propName) {
		return !!this.groupBy.find((g) => g.key === propName)
	}

	// Selection handling

	/**
	 * Get initial selected items
	 */
	get initialSelected() {
		return []
	}

	/**
	 * Get selected items
	 */
	get selected() {
		return this._selected
	}

	/**
	 * Set selected items
	 * @param {Array} selected List of selected items
	 */
	set selected(selected) {
		this._selected = selected
	}

	// Table options handling

	/**
	 * Get initial table options
	 */
	get initialTableOptions() {
		return {
			page: 1,
			itemsPerPage: 10,
			sortBy: [{ key: 'id', order: 'asc' }],
			groupBy: [],
		}
	}

	/**
	 * Get table options
	 */
	get tableOptions() {
		return this._tableOptions
	}

	/**
	 * Set table options
	 * @param {Object} options Table options
	 */
	set tableOptions(tableOptions) {
		this._tableOptions = tableOptions
		this.storeSetting('tableOptions', tableOptions)
	}

	/**
	 * Determine the label to be displayed when grouped
	 * @param {string} group Value of the group
	 * @returns Label to be displayed for the group respecting a possibly existent customGroupValue
	 */
	groupValue(group) {
		let formattedGroup = group
		const groupKey = this.groupBy?.[0].key
		if (
			groupKey &&
			this.propDefs[groupKey] &&
			typeof this.propDefs[groupKey].customGroupValue === 'function'
		) {
			formattedGroup = this.propDefs[groupKey].customGroupValue(
				group,
				this.groupBy,
			)
		}
		return this.groupByTitle + ': ' + formattedGroup
	}

	/**
	 * Enrich a value of an object property to display with icon, label, tooltip and styles.
	 * @param {Object} tableItem Object to display the enriched value for
	 * @param {*} propName Name of the object property to be enriched
	 * @returns Object with complex value label
	 */
	richValue(tableItem, propName) {
		const item = this.getItem(tableItem)
		return typeof this.propDefs[propName].richValue === 'function'
			? this.propDefs[propName].richValue(item, propName)
			: {
					align: 'left',
					icon: '',
					iconStyle: '',
					displayValue: this.getPropValue(item, propName),
					displayStyle: '',
					description: '',
					rawValue: this.getPropValue(item, propName),
				}
	}
}

export default ManagedItems
