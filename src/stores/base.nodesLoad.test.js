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

/** A node summary, as the stream sends it */
const node = (id, extra = {}) => ({ id, name: `n${id}`, ...extra })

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
		// node 1 is known from an earlier load, its detail is open in a view
		store.updateNode(node(1, { name: 'old' }))
		store.setNodeDetailRequester(async () => [
			{ id: 1, values: {}, eventsQueue: [] },
		])
		store.retainNodeDetail(1)
		await vi.advanceTimersByTimeAsync(0)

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
				// the snapshot was taken before the events
				stream.send({ type: 'node', node: node(1, { name: 'old' }) })
			},
			() => {
				const n = store.getNode(1)
				expect(n.name).toBe('new')
				expect(n.statistics).toEqual({ commandsTX: 5 })
				// applied live already, the replay must not add it again
				expect(n.eventsQueue).toHaveLength(1)
				stream.send({ type: 'end' })
			},
		])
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

describe('base store: node detail', () => {
	let store
	let requester

	const detail = (id, extra = {}) => ({
		id,
		values: {
			[`${id}-37-0-currentValue`]: {
				id: `${id}-37-0-currentValue`,
				nodeId: id,
				value: false,
			},
		},
		eventsQueue: [],
		groups: [],
		...extra,
	})

	beforeEach(() => {
		vi.useFakeTimers()
		setActivePinia(createPinia())
		store = useBaseStore()
		requester = vi.fn(async (ids) => ids.map((id) => detail(id)))
		store.setNodeDetailRequester(requester)
		store.updateNode(node(1))
		store.updateNode(node(2))
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	const valueUpdate = (nodeId, value) => ({
		id: `${nodeId}-37-0-currentValue`,
		nodeId,
		value,
	})

	it('loads the detail once, sharing the running request', async () => {
		await Promise.all([
			store.ensureNodesDetail([1]),
			store.ensureNodesDetail([1, 2]),
		])
		await store.ensureNodesDetail([1])

		expect(requester.mock.calls).toEqual([[[1]], [[2]]])
		expect(store.nodeDetail.get(1)).toBe('loaded')
		expect(store.getNode(1).values).toEqual([
			expect.objectContaining({ value: false, newValue: false }),
		])
	})

	it('drops value and node events until the detail is loaded', async () => {
		let reply
		requester.mockImplementation(
			(ids) =>
				new Promise(
					(resolve) =>
						(reply = () => resolve(ids.map((id) => detail(id)))),
				),
		)

		// a summary-only node has no values to update
		store.updateValue(valueUpdate(1, true))
		store.addNodeEvent({ nodeId: 1, event: { time: 1, event: 'x' } })
		expect(store.getNode(1).values).toBeUndefined()

		const loading = store.ensureNodesDetail([1])
		// sent before the reply, so the reply holds it already
		store.updateValue(valueUpdate(1, true))
		reply()
		await loading

		expect(store.getNode(1).values[0].value).toBe(false)
		store.updateValue(valueUpdate(1, true))
		expect(store.getNode(1).values[0].value).toBe(true)
	})

	it('applies detail fields of partial updates only when the detail is loaded', async () => {
		store.updateNode({ id: 1, groups: [{ id: 1 }], name: 'a' }, true)
		expect(store.getNode(1)).toMatchObject({ name: 'a' })
		expect(store.getNode(1).groups).toBeUndefined()

		await store.ensureNodesDetail([1])
		store.updateNode({ id: 1, groups: [{ id: 2 }] }, true)
		expect(store.getNode(1).groups).toEqual([{ id: 2 }])
	})

	it('on a stale notice reloads the detail views show and drops the rest', async () => {
		store.retainNodeDetail(1)
		await store.ensureNodesDetail([1, 2])
		requester.mockClear()
		requester.mockImplementation(async (ids) =>
			ids.map((id) => detail(id, { groups: [{ id: 9 }] })),
		)

		store.updateNode({ ...node(1), detailStale: true })
		store.updateNode({ ...node(2), detailStale: true })
		await vi.advanceTimersByTimeAsync(300)

		expect(requester.mock.calls).toEqual([[[1]]])
		expect(store.getNode(1).groups).toEqual([{ id: 9 }])
		expect(store.getNode(1).detailStale).toBeUndefined()
		expect(store.nodeDetail.has(2)).toBe(false)
		expect(store.getNode(2).values).toBeUndefined()
	})

	it('a reply overtaken by a newer request is ignored', async () => {
		const replies = []
		requester.mockImplementation(
			(ids) => new Promise((resolve) => replies.push(resolve)),
		)
		store.retainNodeDetail(1)
		// the node changes while its detail loads: it is requested again
		store.updateNode({ ...node(1), detailStale: true })
		await vi.advanceTimersByTimeAsync(300)
		expect(replies).toHaveLength(2)

		replies[1]([detail(1, { groups: [{ id: 'new' }] })])
		await vi.advanceTimersByTimeAsync(0)
		replies[0]([detail(1, { groups: [{ id: 'old' }] })])
		await vi.advanceTimersByTimeAsync(0)

		expect(store.getNode(1).groups).toEqual([{ id: 'new' }])
		expect(store.nodeDetail.get(1)).toBe('loaded')
	})

	it('a failed load can be retried', async () => {
		requester.mockRejectedValueOnce(new Error('timeout'))
		await expect(store.ensureNodesDetail([1])).rejects.toThrow('timeout')
		expect(store.nodeDetail.get(1)).toBe('error')

		await store.ensureNodesDetail([1])
		expect(store.nodeDetail.get(1)).toBe('loaded')
	})

	it('ignores a reply for a node removed meanwhile, or unknown to the server', async () => {
		requester.mockImplementation(async () => [detail(1), detail(2)])
		const loading = store.ensureNodesDetail([1, 2, 3])
		store.removeNode({ id: 2 })
		await expect(loading).resolves.toBeUndefined()

		expect(store.nodeDetail.get(1)).toBe('loaded')
		expect(store.nodeDetail.has(2)).toBe(false)
		expect(store.nodeDetail.get(3)).toBe('error')
	})

	it('a node list reload refreshes the detail views show', async () => {
		store.retainNodeDetail(1)
		await store.ensureNodesDetail([1, 2])
		store.releaseNodeDetail(1)
		store.retainNodeDetail(1)
		requester.mockClear()

		const stream = controlledStream()
		vi.stubGlobal('fetch', fetchServing([stream]))
		const done = store.loadNodes({ onMeta: vi.fn() })
		stream.send({ type: 'meta', total: 2 })
		stream.send({ type: 'node', node: node(1) })
		stream.send({ type: 'node', node: node(2) })
		stream.send({ type: 'end' })
		stream.close()
		await done
		await vi.advanceTimersByTimeAsync(0)

		expect(requester.mock.calls).toEqual([[[1]]])
		expect(store.nodeDetail.get(1)).toBe('loaded')
		expect(store.nodeDetail.has(2)).toBe(false)
	})
})
