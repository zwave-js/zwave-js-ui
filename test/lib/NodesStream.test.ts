import { mkdtemp, rm } from 'node:fs/promises'
import type { Server as HttpServer } from 'node:http'
import { createServer, get } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import compression from 'compression'
import express from 'express'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
	compressionFilter,
	sortNodesForLoad,
	streamNodes,
} from '../../api/lib/NodesStream.ts'

// Set before the app config module loads
const testStoreDir = await mkdtemp(join(tmpdir(), 'zui-nodes-stream-'))
process.env.STORE_DIR = testStoreDir

const { default: jsonStore } = await import('../../api/lib/jsonStore.ts')
const { default: storeConfig } = await import('../../api/config/store.ts')
const { default: app } = await import('../../api/app.ts')

const servers: HttpServer[] = []

async function listen(handler: express.Express): Promise<string> {
	const server = createServer(handler)
	servers.push(server)
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
	return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

/** GET with gzip accepted; returns headers and the decoded body */
function getGzip(
	url: string,
): Promise<{ headers: Record<string, unknown>; text: string }> {
	return new Promise((resolve, reject) => {
		get(url, { headers: { 'Accept-Encoding': 'gzip' } }, (res) => {
			const chunks: Buffer[] = []
			res.on('data', (c: Buffer) => chunks.push(c))
			res.on('end', () => {
				const raw = Buffer.concat(chunks)
				resolve({
					headers: res.headers,
					text: (res.headers['content-encoding'] === 'gzip'
						? gunzipSync(raw)
						: raw
					).toString(),
				})
			})
		}).on('error', reject)
	})
}

const parse = (text: string) =>
	text
		.trim()
		.split('\n')
		.map((l) => JSON.parse(l))

function streamingApp(
	ids: number[],
	getNode: (id: number) => unknown,
): express.Express {
	const a = express()
	a.use(compression({ filter: compressionFilter }))
	a.get('/nodes', (req, res) => {
		void streamNodes(res, { cntStatus: 'ok' }, ids, getNode)
	})
	return a
}

describe('streamNodes', () => {
	afterEach(async () => {
		await Promise.all(
			servers
				.splice(0)
				.map((s) => new Promise((resolve) => s.close(resolve))),
		)
	})

	it('writes meta, one line per node and end, gzipped', async () => {
		const nodes = new Map(
			[1, 2, 3].map((id) => [id, { id, name: `node ${id}` }]),
		)
		const url = await listen(
			streamingApp([1, 2, 3, 4], (id) => nodes.get(id)),
		)

		const { headers, text } = await getGzip(`${url}/nodes`)

		expect(headers['content-type']).toBe(
			'application/x-ndjson; charset=utf-8',
		)
		expect(headers['content-encoding']).toBe('gzip')
		// node 4 is gone by the time its turn comes: skipped
		expect(parse(text)).toEqual([
			{ type: 'meta', total: 4, cntStatus: 'ok' },
			{ type: 'node', node: { id: 1, name: 'node 1' } },
			{ type: 'node', node: { id: 2, name: 'node 2' } },
			{ type: 'node', node: { id: 3, name: 'node 3' } },
			{ type: 'end' },
		])
	})

	it('waits for the slow client without leaking listeners', async () => {
		const warnings: Error[] = []
		const onWarning = (w: Error) => warnings.push(w)
		process.on('warning', onWarning)

		const ids = Array.from({ length: 300 }, (_, i) => i + 1)
		// random text, so gzip output stays large and backpressure kicks in
		const noise = () => Math.random().toString(36).repeat(200)
		const url = await listen(
			streamingApp(ids, (id) => ({ id, noise: noise() })),
		)

		const lines = await new Promise<number>((resolve, reject) => {
			get(
				url + '/nodes',
				{ headers: { 'Accept-Encoding': 'gzip' } },
				(res) => {
					// read slowly, so the server has to wait for drain many times
					res.pause()
					const chunks: Buffer[] = []
					const timer = setInterval(() => {
						let c: Buffer | null
						while ((c = res.read(16_384)) !== null) chunks.push(c)
					}, 5)
					res.on('end', () => {
						clearInterval(timer)
						resolve(
							parse(gunzipSync(Buffer.concat(chunks)).toString())
								.length,
						)
					})
				},
			).on('error', reject)
		})
		process.off('warning', onWarning)

		expect(lines).toBe(ids.length + 2)
		expect(
			warnings.filter((w) => w.name === 'MaxListenersExceededWarning'),
		).toEqual([])
	})

	it('stops reading nodes when the client goes away', async () => {
		const ids = Array.from({ length: 2000 }, (_, i) => i + 1)
		const big = 'x'.repeat(20_000)
		let read = 0
		const url = await listen(
			streamingApp(ids, (id) => {
				read++
				return { id, big }
			}),
		)

		await new Promise<void>((resolve) => {
			const req = get(`${url}/nodes`, (res) => {
				res.once('data', () => {
					req.destroy()
					resolve()
				})
			})
			req.on('error', () => {})
		})
		// give the server a moment to notice the closed socket
		await new Promise((resolve) => setTimeout(resolve, 200))

		expect(read).toBeGreaterThan(0)
		expect(read).toBeLessThan(ids.length)
	})
})

describe('sortNodesForLoad', () => {
	it('puts the controller first and virtual nodes last', () => {
		const sorted = sortNodesForLoad([
			{ id: 0xffff, virtual: true },
			{ id: 5 },
			{ id: 3 },
			{ id: 1, isControllerNode: true },
		])
		expect(sorted.map((n) => n.id)).toEqual([1, 3, 5, 0xffff])
	})
})

describe('GET /api/nodes', () => {
	beforeAll(async () => {
		await jsonStore.init(storeConfig)
	})

	afterAll(async () => {
		await Promise.all(
			servers
				.splice(0)
				.map((s) => new Promise((resolve) => s.close(resolve))),
		)
		await rm(testStoreDir, { recursive: true, force: true })
	})

	it('streams an empty list before the gateway starts', async () => {
		const url = await listen(app)
		const { headers, text } = await getGzip(`${url}/api/nodes`)

		expect(headers['content-type']).toBe(
			'application/x-ndjson; charset=utf-8',
		)
		expect(parse(text)).toEqual([
			{ type: 'meta', total: 0, debugCaptureActive: false },
			{ type: 'end' },
		])
	})
})
