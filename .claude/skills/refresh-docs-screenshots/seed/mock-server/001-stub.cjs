// @ts-check
// Mock controller with no nodes: they come from fakeNodes.seed.json (see SKILL.md)

/** @type {import('zwave-js/Testing').MockServerOptions['config']} */
module.exports.default = {
	controller: {
		// a real 700 series stick, so the controller row isn't "Unknown product"
		capabilities: {
			manufacturerId: 0x027a,
			productType: 0x0001,
			productId: 0x000d,
		},
	},
	nodes: [],
}
