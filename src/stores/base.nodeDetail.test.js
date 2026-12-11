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
import {
	controlledStream,
	fetchServing,
	importBaseStore,
	node,
} from './base.test-helpers.js'

let useBaseStore

beforeAll(async () => {
	useBaseStore = await importBaseStore()
})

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

const valueUpdate = (nodeId, value) => ({
	id: `${nodeId}-37-0-currentValue`,
	nodeId,
	value,
})

/** A requester whose replies the test sends: reply(index, details) */
function deferredRequester() {
	const pending = []
	const requester = vi.fn(
		(ids, apply) =>
			new Promise((resolve) => pending.push({ ids, apply, resolve })),
	)
	requester.reply = (index, details) => {
		const { ids, apply, resolve } = pending[index]
		apply(details ?? ids.map((id) => detail(id)))
		resolve()
	}
	return requester
}

describe('base store: node detail', () => {
	let store
	let requester
	let retained

	const retain = (id) => {
		retained.push(id)
		store.retainNodeDetail(id)
	}

	beforeEach(() => {
		vi.useFakeTimers()
		setActivePinia(createPinia())
		store = useBaseStore()
		requester = vi.fn(async (ids, apply) =>
			apply(ids.map((id) => detail(id))),
		)
		store.setNodeDetailRequester(requester)
		store.updateNode(node(1))
		store.updateNode(node(2))
		retained = []
	})

	afterEach(async () => {
		// detail state outside the store outlasts it: views, pending reloads
		for (const id of retained) store.releaseNodeDetail(id)
		await vi.runOnlyPendingTimersAsync()
		vi.useRealTimers()
	})

	it('loads the detail once, sharing the running request', async () => {
		await Promise.all([
			store.ensureNodesDetail([1]),
			store.ensureNodesDetail([1, 2]),
		])
		await store.ensureNodesDetail([1])

		expect(requester.mock.calls.map(([ids]) => ids)).toEqual([[1], [2]])
		expect(store.nodeDetail.get(1)).toBe('loaded')
		expect(store.getNode(1).values).toEqual([
			expect.objectContaining({ value: false, newValue: false }),
		])
	})

	it('drops value and node events until the detail is loaded', async () => {
		requester = deferredRequester()
		store.setNodeDetailRequester(requester)

		// a summary-only node has no values to update
		store.updateValue(valueUpdate(1, true))
		store.addNodeEvent({ nodeId: 1, event: { time: 1, event: 'x' } })
		expect(store.getNode(1).values).toBeUndefined()

		const loading = store.ensureNodesDetail([1])
		// sent before the reply, so the reply holds it already
		store.updateValue(valueUpdate(1, true))
		requester.reply(0)
		// sent right after the reply, before the request promise settles
		store.updateValue(valueUpdate(1, 'next'))
		await loading

		expect(store.getNode(1).values[0].value).toBe('next')
	})

	it('drops events while a newer copy of loaded detail is on its way', async () => {
		await store.ensureNodesDetail([1])
		requester = deferredRequester()
		store.setNodeDetailRequester(requester)

		store.fetchNodesDetail([1])
		expect(store.nodeDetail.get(1)).toBe('refreshing')
		store.updateValue(valueUpdate(1, true))
		expect(store.getNode(1).values[0].value).toBe(false)

		requester.reply(0)
		await vi.advanceTimersByTimeAsync(0)
		expect(store.nodeDetail.get(1)).toBe('loaded')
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
		retain(1)
		await store.ensureNodesDetail([1, 2])
		requester.mockClear()
		requester.mockImplementation(async (ids, apply) =>
			apply(ids.map((id) => detail(id, { groups: [{ id: 9 }] }))),
		)

		store.updateNode({ ...node(1), detailStale: true })
		store.updateNode({ ...node(2), detailStale: true })
		await vi.advanceTimersByTimeAsync(300)

		expect(requester.mock.calls.map(([ids]) => ids)).toEqual([[1]])
		expect(store.getNode(1).groups).toEqual([{ id: 9 }])
		expect(store.getNode(1).detailStale).toBeUndefined()
		expect(store.nodeDetail.has(2)).toBe(false)
		expect(store.getNode(2).values).toBeUndefined()
	})

	it('ignores a reply overtaken by a newer request, and waits for the newer one', async () => {
		requester = deferredRequester()
		store.setNodeDetailRequester(requester)
		retain(1)
		const waiting = vi.fn()
		void store.ensureNodesDetail([1]).then(waiting)

		// the node changes while its detail loads: it is requested again
		store.updateNode({ ...node(1), detailStale: true })
		await vi.advanceTimersByTimeAsync(300)
		expect(requester).toHaveBeenCalledTimes(2)

		requester.reply(0, [detail(1, { groups: [{ id: 'old' }] })])
		await vi.advanceTimersByTimeAsync(0)
		expect(waiting).not.toHaveBeenCalled()

		requester.reply(1, [detail(1, { groups: [{ id: 'new' }] })])
		await vi.advanceTimersByTimeAsync(0)

		expect(waiting).toHaveBeenCalled()
		expect(store.getNode(1).groups).toEqual([{ id: 'new' }])
		expect(store.nodeDetail.get(1)).toBe('loaded')
	})

	it('a failure of an overtaken request leaves the newer one alone', async () => {
		const rejects = []
		requester.mockImplementation(
			(ids, apply) =>
				new Promise((resolve, reject) => {
					rejects.push(reject)
					if (rejects.length === 2) {
						apply(ids.map((id) => detail(id)))
						resolve()
					}
				}),
		)
		store.fetchNodesDetail([1])
		store.fetchNodesDetail([1])
		await vi.advanceTimersByTimeAsync(0)
		expect(store.nodeDetail.get(1)).toBe('loaded')

		rejects[0](new Error('timeout'))
		await vi.advanceTimersByTimeAsync(0)
		expect(store.nodeDetail.get(1)).toBe('loaded')
	})

	it('keeps reloading stale detail while any view still shows it', async () => {
		retain(1)
		retain(1)
		await store.ensureNodesDetail([1])
		store.releaseNodeDetail(1)
		retained.pop()
		requester.mockClear()

		store.updateNode({ ...node(1), detailStale: true })
		await vi.advanceTimersByTimeAsync(300)
		expect(requester).toHaveBeenCalledTimes(1)
		expect(store.nodeDetail.get(1)).toBe('loaded')
	})

	it('a reset forgets the detail with the nodes', async () => {
		await store.ensureNodesDetail([1])
		store.resetNodes()
		store.updateNode(node(1))

		// a summary-only node: value events must not reach it
		store.updateValue({ id: '1-37-0-currentValue', nodeId: 1, value: true })
		expect(store.nodeDetail.has(1)).toBe(false)
		expect(store.getNode(1).values).toBeUndefined()
	})

	it('a failed load ends in the error state and can be retried', async () => {
		requester.mockRejectedValueOnce(new Error('timeout'))
		await store.ensureNodesDetail([1])
		expect(store.nodeDetail.get(1)).toBe('error')

		await store.ensureNodesDetail([1])
		expect(store.nodeDetail.get(1)).toBe('loaded')
	})

	it('ignores a reply for a node removed meanwhile, or unknown to the server', async () => {
		requester.mockImplementation(async (ids, apply) =>
			apply([detail(1), detail(2)]),
		)
		const loading = store.ensureNodesDetail([1, 2, 3])
		store.removeNode({ id: 2 })
		await loading

		expect(store.nodeDetail.get(1)).toBe('loaded')
		expect(store.nodeDetail.has(2)).toBe(false)
		expect(store.nodeDetail.get(3)).toBe('error')
	})

	it('a node list reload refreshes the detail views show', async () => {
		retain(1)
		await store.ensureNodesDetail([1, 2])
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

		expect(requester.mock.calls.map(([ids]) => ids)).toEqual([[1]])
		expect(store.nodeDetail.get(1)).toBe('loaded')
		expect(store.nodeDetail.has(2)).toBe(false)
	})

	it('a node list reload keeps the loaded detail until its reload', async () => {
		retain(1)
		await store.ensureNodesDetail([1])
		requester = deferredRequester()
		store.setNodeDetailRequester(requester)

		const stream = controlledStream()
		vi.stubGlobal('fetch', fetchServing([stream]))
		const done = store.loadNodes({ onMeta: vi.fn() })
		stream.send({ type: 'meta', total: 1 })
		stream.send({ type: 'node', node: node(1) })
		stream.send({ type: 'end' })
		stream.close()
		await done

		// the summary has no values: the old ones stay on screen meanwhile
		expect(store.getNode(1).values).toHaveLength(1)
		requester.reply(0)
		await vi.advanceTimersByTimeAsync(0)
		expect(store.nodeDetail.get(1)).toBe('loaded')
	})
})
