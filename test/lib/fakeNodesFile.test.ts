import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

// Set before the app config module loads: a relative path, like a user would
const testDir = await mkdtemp(join(tmpdir(), 'zui-fake-nodes-'))
const testFile = join(testDir, 'fakeNodes.json')
process.env.FAKE_NODES_FILE = relative(process.cwd(), testFile)

const { fakeNodesFile, fakeNodesFileEnv } = await import(
	'../../api/config/app.ts'
)
const { default: ZwaveClient } = await import('../../api/lib/ZwaveClient.ts')
const LogManager = await import('../../api/lib/logger.ts')

// the same instance ZwaveClient logs to: winston reuses module loggers
const logger = LogManager.module('Z-Wave')

function createClient() {
	const client = Object.create(ZwaveClient.prototype)
	client._nodes = new Map()
	client.emitNodeUpdate = vi.fn()
	return client
}

describe('FAKE_NODES_FILE', () => {
	afterAll(async () => {
		delete process.env.FAKE_NODES_FILE
		await rm(testDir, { recursive: true, force: true })
	})

	it('exports the env value as given', () => {
		expect(fakeNodesFileEnv).toBe(process.env.FAKE_NODES_FILE)
	})

	it('resolves the fake nodes file to an absolute path', () => {
		expect(fakeNodesFile).toBe(testFile)
	})

	const value = { commandClass: 37, endpoint: 0, property: 'currentValue' }

	it('loads the nodes and logs the line capture.mjs waits for', async () => {
		await writeFile(
			testFile,
			JSON.stringify([
				{ id: 2, values: [value] },
				{ id: 3, values: [] },
			]),
		)
		const info = vi.spyOn(logger, 'info')
		const client = createClient()

		await client.loadFakeNodes()

		expect([...client._nodes.keys()]).toEqual([2, 3])
		const node = client._nodes.get(2)
		expect(node.values).toEqual({ [client._getValueID(value)]: value })
		expect(node.inited).toBe(false)
		expect(client.emitNodeUpdate).toHaveBeenCalledTimes(2)
		expect(info).toHaveBeenCalledWith(
			`Loaded 2 fake nodes from ${testFile}`,
		)
		info.mockRestore()
	})

	it('warns when the file it names is missing', async () => {
		await rm(testFile, { force: true })
		const warn = vi.spyOn(logger, 'warn')
		const client = createClient()

		await client.loadFakeNodes()

		expect(client._nodes.size).toBe(0)
		expect(warn).toHaveBeenCalledWith(
			`FAKE_NODES_FILE not found: ${testFile}`,
		)
		warn.mockRestore()
	})

	it('rejects a file that is not JSON', async () => {
		await writeFile(testFile, 'not json')
		await expect(createClient().loadFakeNodes()).rejects.toThrow(
			SyntaxError,
		)
	})
})
