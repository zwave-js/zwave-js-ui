import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

let useBaseStore

beforeAll(async () => {
	const data = new Map()
	vi.stubGlobal('localStorage', {
		getItem: (k) => data.get(k) ?? null,
		setItem: (k, v) => data.set(k, String(v)),
		removeItem: (k) => data.delete(k),
	})
	// read when the store module loads
	vi.stubGlobal('window', {
		matchMedia: () => ({ matches: false, addEventListener() {} }),
	})
	useBaseStore = (await import('./base.js')).default
})

/** A fetch response whose NDJSON lines the test sends one by one */
function controlledStream() {
	let controller
	const body = new ReadableStream({
		start(c) {
			controller = c
		},
	})
	const encoder = new TextEncoder()
	return {
		response: new Response(body, {
			headers: { 'Content-Type': 'application/x-ndjson' },
		}),
		send(line) {
			this.sendRaw(JSON.stringify(line) + '\n')
		},
		sendRaw(text) {
			controller.enqueue(encoder.encode(text))
		},
		close() {
			controller.close()
		},
		error(reason) {
			controller.error(reason)
		},
	}
}

/** Serves `streams` in order; an aborted request errors its body, like fetch */
function fetchServing(streams) {
	return vi.fn(async (url, { signal }) => {
		const s = streams.shift()
		signal.addEventListener('abort', () => s.error(signal.reason))
		return s.response
	})
}

const node = (id, extra = {}) => ({
	id,
	name: `n${id}`,
	values: {},
	eventsQueue: [],
	...extra,
})

describe('base store: streamed node list', () => {
	let store
	let stream

	beforeEach(() => {
		vi.useFakeTimers()
		setActivePinia(createPinia())
		store = useBaseStore()
		stream = controlledStream()
		vi.stubGlobal('fetch', fetchServing([stream]))
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	async function run(steps) {
		const onMeta = vi.fn()
		const done = store.loadNodes({ onMeta })
		for (const step of steps) {
			step()
			await vi.advanceTimersByTimeAsync(250)
		}
		stream.close()
		await done
		return onMeta
	}

	it('fills the store in batches and reports progress', async () => {
		const onMeta = await run([
			() => stream.send({ type: 'meta', total: 2, cntStatus: 'ok' }),
			() => stream.send({ type: 'node', node: node(1) }),
			() => {
				expect(store.nodes.map((n) => n.id)).toEqual([1])
				expect(store.nodesLoad).toMatchObject({
					state: 'loading',
					received: 1,
					total: 2,
				})
				stream.send({ type: 'node', node: node(2) })
				stream.send({ type: 'end' })
			},
		])

		expect(onMeta).toHaveBeenCalledWith(
			expect.objectContaining({ cntStatus: 'ok' }),
		)
		expect(store.nodes.map((n) => n.id)).toEqual([1, 2])
		expect(store.nodesLoad.state).toBe('done')
	})

	it('replays events that arrived before the node line over the older snapshot', async () => {
		await run([
			() => stream.send({ type: 'meta', total: 1 }),
			() => {
				// node 1 is not streamed yet: socket events overtake it
				store.applyNodeEvent(
					1,
					'updateNode',
					{ id: 1, name: 'new' },
					true,
				)
				store.applyNodeEvent(1, 'setStatistics', {
					nodeId: 1,
					statistics: { commandsTX: 5 },
				})
				store.applyNodeEvent(1, 'addNodeEvent', {
					nodeId: 1,
					event: { time: 10, event: 'notification', args: [] },
				})
			},
			() => {
				// the snapshot was taken before the events and already holds
				// the node event, which must not be added twice
				stream.send({
					type: 'node',
					node: node(1, {
						name: 'old',
						eventsQueue: [
							{ time: 10, event: 'notification', args: [] },
						],
					}),
				})
				stream.send({ type: 'end' })
			},
		])

		const n = store.getNode(1)
		expect(n.name).toBe('new')
		expect(n.statistics).toEqual({ commandsTX: 5 })
		expect(n.eventsQueue).toHaveLength(1)
	})

	it('does not add a background RSSI point the snapshot already holds', async () => {
		const point = { timestamp: 10, channel0: -90 }
		await run([
			() => stream.send({ type: 'meta', total: 1 }),
			() =>
				store.applyNodeEvent(1, 'setStatistics', {
					nodeId: 1,
					statistics: { commandsTX: 5 },
					bgRssi: { ...point },
				}),
			() => {
				stream.send({
					type: 'node',
					node: node(1, {
						isControllerNode: true,
						bgRSSIPoints: [point],
					}),
				})
				stream.send({ type: 'end' })
			},
		])

		const n = store.getNode(1)
		expect(n.bgRSSIPoints).toEqual([point])
		expect(n.statistics).toEqual({ commandsTX: 5 })
	})

	it('removes a node deleted while its line was still on the way', async () => {
		await run([
			() => stream.send({ type: 'meta', total: 1 }),
			() => store.applyNodeEvent(1, 'removeNode', { id: 1 }),
			() => {
				stream.send({ type: 'node', node: node(1) })
				stream.send({ type: 'end' })
			},
		])

		expect(store.nodes).toEqual([])
	})

	it('on reload updates nodes in place and drops the ones the server no longer has', async () => {
		// cleared on the server while this client was away
		store.updateNode(node(1, { firmwareUpdate: { progress: 50 } }))
		store.updateNode(node(2))
		const kept = store.getNode(1)

		await run([
			() => stream.send({ type: 'meta', total: 2 }),
			() => {
				// added live during the load, not part of the stream
				store.applyNodeEvent(3, 'updateNode', node(3))
				stream.send({
					type: 'node',
					node: node(1, { name: 'renamed' }),
				})
				stream.send({ type: 'end' })
			},
		])

		expect(store.nodes.map((n) => n.id)).toEqual([1, 3])
		expect(store.getNode(1)).toBe(kept)
		expect(kept.name).toBe('renamed')
		expect(kept).not.toHaveProperty('firmwareUpdate')
	})

	it('keeps what arrived and throws when the stream ends early', async () => {
		const onMeta = vi.fn()
		const done = store.loadNodes({ onMeta })
		stream.send({ type: 'meta', total: 2 })
		stream.send({ type: 'node', node: node(1) })
		stream.close()

		await expect(done).rejects.toThrow('ended before it was complete')
		expect(store.nodes.map((n) => n.id)).toEqual([1])
		expect(store.nodesLoad.state).toBe('error')
	})

	it('reports auth failures with their code', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () =>
					new Response(JSON.stringify({ success: false, code: 3 }), {
						headers: { 'Content-Type': 'application/json' },
					}),
			),
		)
		await expect(
			store.loadNodes({ onMeta: vi.fn() }),
		).rejects.toMatchObject({ code: 3 })
	})

	it('reports an error page from a proxy by its HTTP status', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () =>
					new Response('<html>Bad Gateway</html>', {
						status: 502,
						headers: { 'Content-Type': 'text/html' },
					}),
			),
		)
		await expect(store.loadNodes({ onMeta: vi.fn() })).rejects.toThrow(
			'HTTP 502',
		)
		expect(store.nodesLoad.state).toBe('error')
	})

	it('fails on a line that is not JSON, keeping the nodes before it', async () => {
		const done = store.loadNodes({ onMeta: vi.fn() })
		stream.send({ type: 'meta', total: 2 })
		stream.send({ type: 'node', node: node(1) })
		stream.sendRaw('{"type":"node",\n')

		await expect(done).rejects.toThrow('cut short or is malformed')
		expect(store.nodes.map((n) => n.id)).toEqual([1])
		expect(store.nodesLoad.state).toBe('error')
	})

	it('gives up when the list stops arriving', async () => {
		const done = store.loadNodes({ onMeta: vi.fn() })
		const failed = expect(done).rejects.toThrow('stopped arriving')
		stream.send({ type: 'meta', total: 2 })
		await vi.advanceTimersByTimeAsync(29000)
		stream.send({ type: 'node', node: node(1) })
		// each line restarts the wait
		await vi.advanceTimersByTimeAsync(29000)
		expect(store.nodesLoad.state).toBe('loading')

		await vi.advanceTimersByTimeAsync(1000)
		await failed
		expect(store.nodes.map((n) => n.id)).toEqual([1])
	})

	it('a new load cancels the running one without errors', async () => {
		const second = controlledStream()
		vi.stubGlobal('fetch', fetchServing([stream, second]))

		const first = store.loadNodes({ onMeta: vi.fn() })
		stream.send({ type: 'meta', total: 1 })
		stream.send({ type: 'node', node: node(1) })
		await vi.advanceTimersByTimeAsync(0)

		const next = store.loadNodes({ onMeta: vi.fn() })

		await expect(first).resolves.toBeUndefined()
		second.send({ type: 'meta', total: 1 })
		second.send({ type: 'node', node: node(7) })
		second.send({ type: 'end' })
		second.close()
		await next

		expect(store.nodes.map((n) => n.id)).toEqual([7])
	})
})
