import { describe, it, expect, vi } from 'vitest'
import ZwaveClient, { type ZUINode } from '../../api/lib/ZwaveClient.ts'
import {
	NODE_DETAIL_KEYS,
	toNodeDetail,
	toNodeSummary,
} from '../../api/lib/shared.ts'
import { socketEvents } from '../../api/lib/SocketEvents.ts'

const node = (id: number): ZUINode =>
	({
		id,
		name: `n${id}`,
		ready: true,
		inited: true,
		available: true,
		failed: false,
		statistics: { commandsTX: 1 },
		values: { [`${id}-37-0-currentValue`]: { id: 'v', value: true } },
		groups: [],
		eventsQueue: [],
		hassDevices: {},
	}) as unknown as ZUINode

/** A client with the given nodes whose socket sends are recorded */
function createClient(nodes: ZUINode[]) {
	const client = Object.create(ZwaveClient.prototype) as ZwaveClient
	client['_nodes'] = new Map(nodes.map((n) => [n.id, n]))
	const sent: { event: string; args: unknown[] }[] = []
	client['socket'] = {
		to: () => ({
			emit: (event: string, ...args: unknown[]) =>
				sent.push({ event, args }),
		}),
	} as any
	return { client, sent }
}

describe('node summary and detail', () => {
	it('the summary drops exactly the detail keys and leaves the node alone', () => {
		const n = node(2)
		const summary = toNodeSummary(n)

		expect(Object.keys(summary).sort()).toEqual(
			Object.keys(n)
				.filter(
					(k) => !(NODE_DETAIL_KEYS as readonly string[]).includes(k),
				)
				.sort(),
		)
		expect(summary).toMatchObject({ id: 2, statistics: { commandsTX: 1 } })
		expect(n.values).toBeDefined()
	})

	it('the detail holds the id and the detail keys the node has', () => {
		const n = node(2)
		expect(toNodeDetail(n)).toEqual({
			id: 2,
			values: n.values,
			groups: [],
			eventsQueue: [],
			hassDevices: {},
		})
	})

	it('getNodesDetail returns the detail of known nodes only', () => {
		const { client } = createClient([node(2), node(3)])
		expect(
			client.getNodesDetail([3, 99]).map((d) => [d.id, !!d.values]),
		).toEqual([[3, true]])
	})

	it('a full node update sends the summary and flags the detail stale', async () => {
		const n = node(2)
		const { client, sent } = createClient([n])

		client.emitNodeUpdate(n)
		client.emitNodeUpdate(n, { groups: [] })
		await new Promise((resolve) => process.nextTick(resolve))

		expect(sent).toEqual([
			{
				event: socketEvents.nodeUpdated,
				args: [{ ...toNodeSummary(n), detailStale: true }, false],
			},
			{
				event: socketEvents.nodeUpdated,
				args: [{ id: 2, groups: [] }, true],
			},
		])
	})

	it('getNodesDetail can be called through the socket API', async () => {
		const { client } = createClient([node(2)])
		vi.spyOn(client, 'driverReady', 'get').mockReturnValue(true)

		const result = await client.callApi('getNodesDetail', [2])

		expect(result.success).toBe(true)
		expect(result.result).toEqual([toNodeDetail(node(2))])
	})
})
