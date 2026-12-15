import { readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { CommandClasses } from '@zwave-js/core'
import { WindowCoveringParameter } from 'zwave-js'

const require = createRequire(import.meta.url)
const dir = path.resolve(import.meta.dirname, '../mock-server')
const files = readdirSync(dir).filter((f) => f.endsWith('.cjs'))
const nodes = files.flatMap(
	(f) => require(path.join(dir, f)).default.nodes ?? [],
)

const ccIds = (node) =>
	node.capabilities.commandClasses.map((cc) =>
		typeof cc === 'number' ? cc : cc.ccId,
	)

describe('mock-server fleet', () => {
	it('loads every file with unique node ids', () => {
		const ids = nodes.map((n) => n.id)
		expect(ids.length).toBeGreaterThan(1)
		expect(new Set(ids).size).toBe(ids.length)
	})

	// The e2e workflow publishes to zwave/nodeID_2/106/0/targetValue/3
	it('keeps the e2e contract on node 2', () => {
		const node = nodes.find((n) => n.id === 2)
		expect(node).toBeDefined()
		expect(ccIds(node)).not.toContain(
			CommandClasses['Node Naming and Location'],
		)
		const windowCovering = node.capabilities.commandClasses.find(
			(cc) => cc.ccId === CommandClasses['Window Covering'],
		)
		expect(windowCovering.supportedParameters).toContain(
			WindowCoveringParameter['Outbound Right'],
		)
	})
})
