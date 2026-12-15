// @ts-check
// Mock controller for the refresh-docs-screenshots skill. It has no nodes:
// the nodes come from fakeNodes.seed.json, so there is nothing to interview
// and the driver is ready in a few seconds.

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
