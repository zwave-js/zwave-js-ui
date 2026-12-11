import { describe, it, expect, vi } from 'vitest'
import ZwaveClient, { type ZUINode } from '../../api/lib/ZwaveClient.ts'
import { toNodeDetail, toNodeSummary } from '../../api/lib/shared.ts'
import { LEGACY_NODES_ROOM, socketEvents } from '../../api/lib/SocketEvents.ts'
import { syncLegacyNodesRoom } from '../../api/lib/SocketManager.ts'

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

interface Sent {
	room: string
	except?: string
	event: string
	args: unknown[]
}

/** A client with the given nodes whose socket sends are recorded */
function createClient(nodes: ZUINode[]) {
	const client = Object.create(ZwaveClient.prototype) as ZwaveClient
	client['_nodes'] = new Map(nodes.map((n) => [n.id, n]))
	const sent: Sent[] = []
	const operator = (room: string, except?: string) => ({
		except: (r: string) => operator(room, r),
		emit: (event: string, ...args: unknown[]) =>
			sent.push({ room, ...(except && { except }), event, args }),
	})
	client['socket'] = { to: (room: string) => operator(room) } as any
	return { client, sent }
}

const nextTick = () => new Promise((resolve) => process.nextTick(resolve))

/** Summary to the `nodes` channel, whole node to the INITED sockets */
const toBoth = (event: string, summary: unknown, whole: unknown) => [
	{ room: 'nodes', except: LEGACY_NODES_ROOM, event, args: [summary] },
	{ room: LEGACY_NODES_ROOM, event, args: [whole] },
]

describe('node summary and detail', () => {
	it('the summary drops exactly the detail keys and leaves the node alone', () => {
		const n = node(2)
		const summary = toNodeSummary(n)

		expect(Object.keys(summary).sort()).toEqual([
			'available',
			'failed',
			'id',
			'inited',
			'name',
			'ready',
			'statistics',
		])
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
		await nextTick()

		expect(sent).toEqual([
			{
				room: 'nodes',
				except: LEGACY_NODES_ROOM,
				event: socketEvents.nodeUpdated,
				args: [{ ...toNodeSummary(n), detailStale: true }, false],
			},
			{
				room: LEGACY_NODES_ROOM,
				event: socketEvents.nodeUpdated,
				args: [n, false],
			},
			{
				room: 'nodes',
				event: socketEvents.nodeUpdated,
				args: [{ id: 2, groups: [] }, true],
			},
		])
	})

	it('a found node is sent as a summary, whole to INITED sockets', async () => {
		const n = node(2)
		const { client, sent } = createClient([])
		vi.spyOn(client, 'driverReady', 'get').mockReturnValue(true)
		vi.spyOn(client as any, '_createNode').mockReturnValue(n)
		vi.spyOn(client as any, 'logNode').mockReturnValue(undefined)
		client['_pendingInclusionNodeIds'] = new Set()

		client['_onNodeFound']({ id: 2 } as any)
		await nextTick()

		expect(sent).toEqual([
			...toBoth(
				socketEvents.nodeFound,
				{ node: toNodeSummary(n) },
				{ node: n },
			),
			// the full update that follows, as for any other node
			...toBoth(
				socketEvents.nodeUpdated,
				{ ...toNodeSummary(n), detailStale: true },
				n,
			).map((s) => ({ ...s, args: [...s.args, false] })),
		])
	})

	it('a removed node is sent as a summary, whole to INITED sockets', async () => {
		const n = node(2)
		const { client, sent } = createClient([n])
		client['_pendingInclusionNodeIds'] = new Set()
		client['storeNodes'] = {}

		client['_removeNode'](2)
		await nextTick()

		expect(sent).toEqual(
			toBoth(socketEvents.nodeRemoved, toNodeSummary(n), n),
		)
	})

	it('getNodesDetail can be called through the socket API', async () => {
		const { client } = createClient([node(2)])
		vi.spyOn(client, 'driverReady', 'get').mockReturnValue(true)

		const result = await client.callApi('getNodesDetail', [2])

		expect(result.success).toBe(true)
		expect(result.result).toEqual([toNodeDetail(node(2))])
	})
})

describe('legacy nodes room', () => {
	const fakeSocket = (legacyInit: boolean, rooms: string[]) => {
		const socket = {
			data: { legacyInit },
			rooms: new Set(rooms),
			join: (r: string) => void socket.rooms.add(r),
			leave: (r: string) => void socket.rooms.delete(r),
		}
		return socket
	}

	it('holds the INITED sockets in the nodes channel, whatever the order', async () => {
		// INITED after SUBSCRIBE
		const late = fakeSocket(false, ['nodes'])
		await syncLegacyNodesRoom(late as any)
		expect(late.rooms.has(LEGACY_NODES_ROOM)).toBe(false)
		late.data.legacyInit = true
		await syncLegacyNodesRoom(late as any)
		expect(late.rooms.has(LEGACY_NODES_ROOM)).toBe(true)

		// UNSUBSCRIBE
		late.rooms.delete('nodes')
		await syncLegacyNodesRoom(late as any)
		expect(late.rooms.has(LEGACY_NODES_ROOM)).toBe(false)

		const modern = fakeSocket(false, ['nodes'])
		await syncLegacyNodesRoom(modern as any)
		expect(modern.rooms.has(LEGACY_NODES_ROOM)).toBe(false)
	})
})
