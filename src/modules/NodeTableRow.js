import { computed, reactive, toRaw } from 'vue'

const lwrDataRates = new WeakMap()

/**
 * Returns a function that turns a node into its table item. The item behaves
 * like the node, but its key list only has the keys the table is sorted by.
 * The same node always gets the same item.
 * @param {() => string[]} getSortKeys
 */
export function createTableRows(getSortKeys) {
	const rows = new WeakMap()

	return (node) => {
		const raw = toRaw(node)
		if (!rows.has(raw)) {
			const reactiveNode = reactive(raw)
			rows.set(
				raw,
				// Vuetify copies all listed properties of every item before it
				// sorts. With all keys listed, any change to a node sorts again.
				// The target must be the raw node, because the `ownKeys` trap
				// also lists the keys of its target.
				new Proxy(raw, {
					get: (_, key) => reactiveNode[key],
					set: (_, key, value) =>
						Reflect.set(reactiveNode, key, value),
					// `in` also tracks a key that the node does not have yet
					ownKeys: () =>
						getSortKeys().filter((key) => key in reactiveNode),
				}),
			)
		}
		return rows.get(raw)
	}
}

/** Returns the node behind a table item, with all properties in its key list */
export function toNode(row) {
	return reactive(toRaw(row))
}

/**
 * Returns the data rate of the last working route. New statistics replace the
 * whole `statistics` object, but readers only update when the rate changes.
 */
export function lwrDataRate(node) {
	const raw = toRaw(node)
	if (!lwrDataRates.has(raw)) {
		lwrDataRates.set(
			raw,
			computed(() => reactive(raw).statistics?.lwr?.protocolDataRate),
		)
	}
	return lwrDataRates.get(raw).value
}
