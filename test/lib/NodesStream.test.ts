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
	sendNodeList,
	sortNodesForLoad,
	streamNodes,
} from '../../api/lib/NodesStream.ts'
import { toNodeSummary } from '../../api/lib/shared.ts'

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

/** What the server side of a stream did, for the tests to check */
interface StreamProbe {
	blockedWrites: number
	/** writes made while waiting for `drain` */
	writesWhileBlocked: number
	ended: boolean
	closed: Promise<void>
}

function streamingApp(
	ids: number[],
	getNode: (id: number) => unknown,
	probe?: StreamProbe,
): express.Express {
	const a = express()
	a.use(compression({ filter: compressionFilter }))
	a.get('/nodes', (req, res) => {
		if (probe) {
			const write = res.write.bind(res) as (chunk: string) => boolean
			let blocked = false
			res.on('drain', () => (blocked = false))
			res.write = ((chunk: string) => {
				if (blocked) probe.writesWhileBlocked++
				const ok = write(chunk)
				if (!ok) {
					probe.blockedWrites++
					blocked = true
				}
				return ok
			}) as typeof res.write
			const end = res.end.bind(res)
			res.end = ((...args: Parameters<typeof res.end>) => {
				probe.ended = true
				return end(...args)
			}) as typeof res.end
			probe.closed = new Promise((resolve) =>
				res.on('close', () => resolve()),
			)
		}
		void streamNodes(res, { cntStatus: 'ok' }, ids, getNode)
	})
	return a
}

const newProbe = (): StreamProbe => ({
	blockedWrites: 0,
	writesWhileBlocked: 0,
	ended: false,
	closed: Promise.resolve(),
})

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
		const probe = newProbe()
		const url = await listen(
			streamingApp(ids, (id) => ({ id, noise: noise() }), probe),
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
		// the server did have to wait for the client
		expect(probe.blockedWrites).toBeGreaterThan(0)
		expect(probe.writesWhileBlocked).toBe(0)
		expect(
			warnings.filter((w) => w.name === 'MaxListenersExceededWarning'),
		).toEqual([])
	})

	it('stops reading nodes when the client goes away', async () => {
		const ids = Array.from({ length: 2000 }, (_, i) => i + 1)
		const big = 'x'.repeat(20_000)
		let read = 0
		const probe = newProbe()
		const url = await listen(
			streamingApp(
				ids,
				(id) => {
					read++
					return { id, big }
				},
				probe,
			),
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
		await probe.closed
		const readAtClose = read
		// one more loop turn: a running write may still finish
		await new Promise((resolve) => setImmediate(resolve))

		expect(read).toBeGreaterThan(0)
		expect(read).toBeLessThanOrEqual(readAtClose + 1)
		expect(read).toBeLessThan(ids.length)
		expect(probe.ended).toBe(false)
	})
})

describe('sendNodeList', () => {
	afterEach(async () => {
		await Promise.all(
			servers
				.splice(0)
				.map((s) => new Promise((resolve) => s.close(resolve))),
		)
	})

	function listApp(
		nodes: Map<number, Record<string, unknown> & { id: number }>,
		meta: Record<string, unknown> = {},
		toLine: (node: any) => unknown = (node) => node,
	) {
		const errors: Error[] = []
		const a = express()
		a.use(compression({ filter: compressionFilter, threshold: 1024 }))
		a.get('/nodes', (req, res) => {
			void sendNodeList(
				res,
				nodes as any,
				meta,
				(e) => errors.push(e),
				toLine,
			)
		})
		return { a, errors }
	}

	it('streams the nodes in load order, gzipped', async () => {
		const big = 'x'.repeat(2000)
		const nodes = new Map(
			[
				{ id: 0xffff, virtual: true, big },
				{ id: 7, big },
				{ id: 1, isControllerNode: true, big },
			].map((n) => [n.id, n]),
		)
		const { a } = listApp(nodes, { cntStatus: 'ok' })

		const { headers, text } = await getGzip(`${await listen(a)}/nodes`)

		expect(headers['content-encoding']).toBe('gzip')
		const lines = parse(text)
		expect(lines[0]).toEqual({ type: 'meta', total: 3, cntStatus: 'ok' })
		expect(lines.slice(1, -1).map((l) => l.node.id)).toEqual([1, 7, 0xffff])
		expect(lines.at(-1)).toEqual({ type: 'end' })
	})

	it('meta keys cannot replace the line type or the total', async () => {
		const { a } = listApp(new Map([[1, { id: 1 }]]), {
			type: 'node',
			total: 99,
			cntStatus: 'ok',
		})

		const lines = parse(
			await (await fetch(`${await listen(a)}/nodes`)).text(),
		)

		expect(lines[0]).toEqual({ type: 'meta', total: 1, cntStatus: 'ok' })
	})

	it('sends each node as the mapper returns it', async () => {
		const n = {
			id: 2,
			name: 'n2',
			values: { v: { value: 1 } },
			groups: [],
		}
		const nodes = new Map([[2, n]])

		const full = parse(
			await (
				await fetch(`${await listen(listApp(nodes).a)}/nodes`)
			).text(),
		)
		const summary = parse(
			await (
				await fetch(
					`${await listen(listApp(nodes, {}, toNodeSummary).a)}/nodes`,
				)
			).text(),
		)

		expect(full[1].node).toEqual(n)
		expect(summary[1].node).toEqual({ id: 2, name: 'n2' })
	})

	it('answers with a JSON error when it fails before sending anything', async () => {
		const { a, errors } = listApp(new Map(), {
			bad: {
				toJSON() {
					throw new Error('no meta')
				},
			},
		})

		const res = await fetch(`${await listen(a)}/nodes`)

		expect(await res.json()).toEqual({ success: false, message: 'no meta' })
		expect(errors.map((e) => e.message)).toEqual(['no meta'])
	})

	it('cuts the connection when a node fails mid-stream', async () => {
		const nodes = new Map<number, any>([
			[1, { id: 1 }],
			[
				2,
				{
					id: 2,
					toJSON() {
						throw new Error('bad node')
					},
				},
			],
		])
		const { a, errors } = listApp(nodes)

		const body = await fetch(`${await listen(a)}/nodes`).then(
			(res) => res.text(),
			(error: Error) => error,
		)

		// either the read fails, or the list arrives without its end line
		if (typeof body === 'string') {
			expect(body).not.toContain('"type":"end"')
		}
		expect(errors.map((e) => e.message)).toEqual(['bad node'])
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

	it('refuses the list to a client that is not logged in', async () => {
		const settings = jsonStore.get(storeConfig.settings) ?? {}
		await jsonStore.put(storeConfig.settings, {
			...settings,
			gateway: { ...settings.gateway, authEnabled: true },
		})
		try {
			const res = await fetch(`${await listen(app)}/api/nodes`, {
				headers: { Accept: 'application/x-ndjson' },
			})

			expect(res.headers.get('content-type')).toMatch(
				/^application\/json/,
			)
			expect(await res.json()).toMatchObject({ success: false, code: 3 })
		} finally {
			await jsonStore.put(storeConfig.settings, settings)
		}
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
