import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { CommandClasses, Protocols } from '@zwave-js/core'
import { ProvisioningEntryStatus } from 'zwave-js'
import ZwaveClient, { MAX_CACHED_SNIPPETS } from '../../api/lib/ZwaveClient.ts'
import jsonStore from '../../api/lib/jsonStore.ts'
import { socketEvents } from '../../api/lib/SocketEvents.ts'

// Tests that only touch `throttledFunctions` skip the real constructor with
// `createClient()`; tests that need instance-field callbacks run it through
// `createConstructedClient()`, which mocks `jsonStore`.
function createClient() {
	const client = Object.create(ZwaveClient.prototype) as ZwaveClient
	client['throttledFunctions'] = new Map()
	return client
}

// the real constructor reads its stores; any empty value lets it run
function createConstructedClient(cfg: Record<string, unknown> = {}) {
	vi.spyOn(jsonStore, 'get').mockImplementation((entry: any) =>
		Array.isArray(entry?.default) ? [] : {},
	)
	return new ZwaveClient(cfg as any, null as any)
}

describe('#ZwaveClient', () => {
	describe('#throttle()', () => {
		let client: ZwaveClient

		beforeEach(() => {
			vi.useFakeTimers({ now: 0 })
			client = createClient()
		})

		afterEach(() => {
			vi.useRealTimers()
		})

		function throttle(fn: () => void, wait = 1000) {
			client['throttle']('key', fn, wait)
		}

		it('runs the first call immediately', () => {
			const fn = vi.fn()
			throttle(fn)
			expect(fn).toHaveBeenCalledTimes(1)
		})

		it('coalesces a burst into a single trailing run with the latest fn', () => {
			const calls: string[] = []
			throttle(() => calls.push('first'))
			vi.advanceTimersByTime(100)
			throttle(() => calls.push('second'))
			vi.advanceTimersByTime(100)
			throttle(() => calls.push('third'))

			expect(calls).to.deep.equal(['first'])

			vi.advanceTimersByTime(1000)
			expect(calls).to.deep.equal(['first', 'third'])
		})

		it('coalesces calls made while a fn slower than wait was running', () => {
			const startedAt: number[] = []
			// `vi.setSystemTime` shifts every pending timer deadline along with
			// the clock, so a slow `fn` here models a clock jump. A blocked
			// event loop instead leaves deadlines in place and fires them late.
			// Both reach the push-back branch and end at the same run times.
			const slowFn = () => {
				startedAt.push(Date.now())
				vi.setSystemTime(Date.now() + 2500)
			}

			throttle(slowFn)
			expect(startedAt).to.deep.equal([0])

			// These three calls land after the slow run returned, inside the
			// window it pushed forward
			throttle(slowFn)
			throttle(slowFn)
			throttle(slowFn)
			expect(startedAt).to.deep.equal([0])

			vi.advanceTimersByTime(1000)
			expect(startedAt).to.deep.equal([0, 3500])
		})

		it('pushes back a trailing run queued 500ms into a 2500ms fn', () => {
			const startedAt: number[] = []
			let reentered = false
			const slowFn = () => {
				const start = Date.now()
				startedAt.push(start)
				if (!reentered) {
					reentered = true
					// A synchronous `fn` blocks the event loop for its whole
					// duration, so only `fn` itself can call in mid-run
					vi.setSystemTime(start + 500)
					throttle(slowFn)
				}
				vi.setSystemTime(start + 2500)
			}

			throttle(slowFn)
			expect(startedAt).to.deep.equal([0])
			expect(Date.now()).to.equal(2500)

			// The call at 500 queued a trailing timer, and the clock jump moved
			// its deadline out along with everything else
			vi.advanceTimersByTime(500)
			expect(startedAt).to.deep.equal([0])

			vi.advanceTimersByTime(500)
			expect(startedAt).to.deep.equal([0, 3500])
		})

		it('delays the trailing run until wait ms after a slow fn returned', () => {
			const startedAt: number[] = []
			let reentered = false
			const slowFn = () => {
				startedAt.push(Date.now())
				vi.setSystemTime(Date.now() + 2500)
				if (!reentered) {
					reentered = true
					throttle(slowFn)
				}
			}

			throttle(slowFn)
			expect(startedAt).to.deep.equal([0])

			// The re-entrant call landed inside the first run, so its trailing
			// timer comes due before the window ends
			vi.advanceTimersByTime(500)
			expect(startedAt).to.deep.equal([0])

			vi.advanceTimersByTime(500)
			expect(startedAt).to.deep.equal([0, 3500])
		})

		it('runs on the leading edge again once wait has passed', () => {
			const fn = vi.fn()
			throttle(fn)
			vi.advanceTimersByTime(1001)
			throttle(fn)
			expect(fn).toHaveBeenCalledTimes(2)
		})

		it('drops a pending trailing run when a later call takes the leading edge', () => {
			const fn = vi.fn()
			throttle(fn)
			vi.setSystemTime(500)
			throttle(fn)
			expect(fn).toHaveBeenCalledTimes(1)

			// The trailing timer is still armed here, and this call runs the
			// same queued `fn` on the leading edge
			vi.setSystemTime(3600)
			throttle(fn)
			expect(fn).toHaveBeenCalledTimes(2)

			// The armed timer must not add a third run
			vi.advanceTimersByTime(5000)
			expect(fn).toHaveBeenCalledTimes(2)
		})

		it('cancels a pending trailing run on clearThrottle', () => {
			const fn = vi.fn()
			throttle(fn)
			vi.setSystemTime(500)
			throttle(fn)

			client['clearThrottle']('key')
			vi.advanceTimersByTime(5000)
			expect(fn).toHaveBeenCalledTimes(1)
		})

		it('logs a throw on the trailing path instead of crashing the process', () => {
			throttle(() => {})
			vi.setSystemTime(500)
			throttle(() => {
				throw new Error('boom')
			})

			expect(() => vi.advanceTimersByTime(1000)).to.not.throw()
		})

		it('stamps the window even when fn throws', () => {
			const boom = () => {
				vi.setSystemTime(Date.now() + 2500)
				throw new Error('boom')
			}
			expect(() => throttle(boom)).to.throw('boom')

			const fn = vi.fn()
			throttle(fn)
			expect(fn).toHaveBeenCalledTimes(0)

			vi.advanceTimersByTime(1000)
			expect(fn).toHaveBeenCalledTimes(1)
		})
	})

	describe('#firmware updates', () => {
		afterEach(() => {
			vi.restoreAllMocks()
		})

		function createFirmwareClient(options?: {
			disableAutomaticFirmwareUpdateChecks?: boolean
			driverNodes?: Map<number, any>
			getAllAvailableFirmwareUpdates?: () => Promise<Map<number, any[]>>
			getAvailableFirmwareUpdates?: (
				nodeId: number,
				opts?: any,
			) => Promise<any[]>
		}) {
			const putSpy = vi
				.spyOn(jsonStore, 'put')
				.mockResolvedValue(undefined as any)
			const client = createConstructedClient({
				disableAutomaticFirmwareUpdateChecks:
					options?.disableAutomaticFirmwareUpdateChecks ?? false,
			})
			client['driverInfo'] = { name: '0x12345678' } as any
			client['storeNodes'] = {}
			client['driverConnected'] = true
			client['_driver'] = {
				controller: {
					ownNodeId: 1,
					nodes: options?.driverNodes ?? new Map(),
					getAllAvailableFirmwareUpdates:
						options?.getAllAvailableFirmwareUpdates ??
						vi.fn().mockResolvedValue(new Map()),
					getAvailableFirmwareUpdates:
						options?.getAvailableFirmwareUpdates ??
						vi.fn().mockResolvedValue([]),
				},
				ready: true,
			} as any
			return { client, putSpy }
		}

		const sampleUpdate = {
			version: '2.0.0',
			downgrade: false,
			channel: 'stable',
			normalizedVersion: '2.0.0',
			changelog: 'Fix bugs',
			files: [],
			device: {
				manufacturerId: 1,
				productType: 2,
				productId: 3,
				firmwareVersion: '1.0.0',
			},
		}

		function seedNode(
			client: ZwaveClient,
			id: number,
			{
				updates = [] as any[],
				dismissed = {} as Record<string, boolean>,
				lastCheck = 100,
				firmwareUpdate,
				withStore = true,
			}: {
				updates?: any[]
				dismissed?: Record<string, boolean>
				lastCheck?: number
				firmwareUpdate?: any
				withStore?: boolean
			} = {},
		) {
			const node = {
				id,
				...(firmwareUpdate !== undefined ? { firmwareUpdate } : {}),
				availableFirmwareUpdates: [...updates],
				firmwareUpdatesDismissed: { ...dismissed },
				lastFirmwareUpdateCheck: lastCheck,
			} as any
			client['_nodes'].set(id, node)
			if (withStore) {
				client['storeNodes'][id] = {
					availableFirmwareUpdates: [...updates],
					firmwareUpdatesDismissed: { ...dismissed },
					lastFirmwareUpdateCheck: lastCheck,
				} as any
			}
			return node
		}

		it('checkAllNodesFirmwareUpdates clears stale updates for eligible nodes omitted from the bulk result map', async () => {
			const driverNodes = new Map([
				[
					2,
					{
						id: 2,
						manufacturerId: 1,
						productType: 2,
						productId: 3,
						firmwareVersion: '2.0.0',
					},
				],
				[
					3,
					{
						id: 3,
						manufacturerId: 1,
						productType: 2,
						productId: 4,
						firmwareVersion: '1.0.0',
					},
				],
				[
					4,
					{
						id: 4,
						manufacturerId: 1,
						productType: 2,
						productId: 5,
						// firmwareVersion unknown -> not included in bulk check
					},
				],
			])

			const { client, putSpy } = createFirmwareClient({
				driverNodes,
				getAllAvailableFirmwareUpdates: vi.fn().mockResolvedValue(
					new Map([
						[
							3,
							[
								{
									...sampleUpdate,
									version: '3.0.0',
								},
							],
						],
					]),
				),
			})

			const node2 = seedNode(client, 2, {
				updates: [sampleUpdate],
				dismissed: { '2.0.0': true },
			})
			const node3 = seedNode(client, 3, {
				lastCheck: 0,
				withStore: false,
			})
			// Node 4 has no firmwareVersion yet (e.g. uninterviewed), so its cached info must not be wiped
			const node4 = seedNode(client, 4, { updates: [sampleUpdate] })

			await client.checkAllNodesFirmwareUpdates()

			expect(node2.availableFirmwareUpdates).to.deep.equal([])
			expect(
				client['storeNodes'][2].availableFirmwareUpdates,
			).to.deep.equal([])
			expect(
				client['storeNodes'][2].firmwareUpdatesDismissed,
			).to.deep.equal({})

			expect(node3.availableFirmwareUpdates).toHaveLength(1)
			expect(node4.availableFirmwareUpdates).to.deep.equal([sampleUpdate])
			expect(putSpy).toHaveBeenCalledTimes(1)
		})

		it('checkAllNodesFirmwareUpdates clears stale updates when bulk result map is empty', async () => {
			const driverNodes = new Map([
				[
					2,
					{
						id: 2,
						manufacturerId: 1,
						productType: 2,
						productId: 3,
						firmwareVersion: '2.0.0',
					},
				],
			])

			const { client, putSpy } = createFirmwareClient({
				driverNodes,
				getAllAvailableFirmwareUpdates: vi
					.fn()
					.mockResolvedValue(new Map()),
			})

			const node2 = seedNode(client, 2, {
				updates: [sampleUpdate],
				dismissed: { '2.0.0': true },
			})

			await client.checkAllNodesFirmwareUpdates()

			expect(node2.availableFirmwareUpdates).to.deep.equal([])
			expect(node2.firmwareUpdatesDismissed).to.deep.equal({})
			expect(
				client['storeNodes'][2].availableFirmwareUpdates,
			).to.deep.equal([])
			expect(putSpy).toHaveBeenCalledTimes(1)
		})

		it('checkAllNodesFirmwareUpdates preserves stale data when getAllAvailableFirmwareUpdates rejects', async () => {
			const { client, putSpy } = createFirmwareClient({
				getAllAvailableFirmwareUpdates: vi
					.fn()
					.mockRejectedValue(new Error('network timeout')),
			})

			const node = seedNode(client, 2, {
				updates: [sampleUpdate],
				dismissed: { '2.0.0': true },
			})

			await expect(client.checkAllNodesFirmwareUpdates()).rejects.toThrow(
				'network timeout',
			)

			expect(node.availableFirmwareUpdates).to.deep.equal([sampleUpdate])
			expect(
				client['storeNodes'][2].availableFirmwareUpdates,
			).to.deep.equal([sampleUpdate])
			expect(node.lastFirmwareUpdateCheck).toBe(100)
			expect(putSpy).not.toHaveBeenCalled()
		})

		it('checkAllNodesFirmwareUpdates skips writing stale results if node firmwareVersion changed in flight', async () => {
			const driverNode = {
				id: 2,
				manufacturerId: 1,
				productType: 2,
				productId: 3,
				firmwareVersion: '1.0.0',
			}
			const driverNodes = new Map([[2, driverNode]])
			const getAllAvailableFirmwareUpdates = vi.fn()
			const { client } = createFirmwareClient({
				driverNodes,
				getAllAvailableFirmwareUpdates,
			})
			getAllAvailableFirmwareUpdates.mockImplementation(() => {
				// Simulate firmware update finishing while bulk check is in flight
				driverNode.firmwareVersion = '2.0.0'
				client['_onNodeFirmwareUpdateFinished'](
					{ id: 2 } as any,
					{
						success: true,
						status: 255,
						reInterview: false,
					} as any,
				)
				return Promise.resolve(new Map([[2, [sampleUpdate]]]))
			})

			const node2 = seedNode(client, 2, {
				updates: [sampleUpdate],
			})

			await client.checkAllNodesFirmwareUpdates()

			expect(node2.availableFirmwareUpdates).to.deep.equal([])
			expect(
				client['storeNodes'][2].availableFirmwareUpdates,
			).to.deep.equal([])
		})

		it('checkAllNodesFirmwareUpdates skips mutating omitted nodes with no stale firmware info', async () => {
			const driverNodes = new Map([
				[
					10,
					{
						id: 10,
						manufacturerId: 1,
						productType: 2,
						productId: 3,
						firmwareVersion: '1.0.0',
					},
				],
			])
			const { client } = createFirmwareClient({
				driverNodes,
				getAllAvailableFirmwareUpdates: vi
					.fn()
					.mockResolvedValue(new Map()),
			})
			const node10 = seedNode(client, 10, {
				lastCheck: 0,
				withStore: false,
			})

			await client.checkAllNodesFirmwareUpdates()

			expect(node10.lastFirmwareUpdateCheck).toBe(0)
			expect(client['storeNodes'][10]).toBeUndefined()
		})

		it('_onNodeFirmwareUpdateFinished clears availableFirmwareUpdates on success without wiping dismissed updates or check time', () => {
			const { client, putSpy } = createFirmwareClient({
				disableAutomaticFirmwareUpdateChecks: true,
			})
			const node = seedNode(client, 5, {
				updates: [sampleUpdate],
				dismissed: { '2.0.0': true },
				firmwareUpdate: { progress: 100 },
			})

			client['_onNodeFirmwareUpdateFinished'](
				{ id: 5 } as any,
				{
					success: true,
					status: 255,
					reInterview: false,
				} as any,
			)

			expect(node.firmwareUpdate).toBeUndefined()
			expect(node.availableFirmwareUpdates).to.deep.equal([])
			expect(node.firmwareUpdatesDismissed).to.deep.equal({
				'2.0.0': true,
			})
			expect(node.lastFirmwareUpdateCheck).toBe(100)
			expect(
				client['storeNodes'][5].availableFirmwareUpdates,
			).to.deep.equal([])
			expect(
				client['storeNodes'][5].firmwareUpdatesDismissed,
			).to.deep.equal({ '2.0.0': true })
			expect(client['storeNodes'][5].lastFirmwareUpdateCheck).toBe(100)
			expect(putSpy).toHaveBeenCalledTimes(1)
		})

		it('_onNodeFirmwareUpdateFinished keeps availableFirmwareUpdates when update fails', () => {
			const { client, putSpy } = createFirmwareClient()
			const node = seedNode(client, 6, {
				updates: [sampleUpdate],
				firmwareUpdate: { progress: 50 },
			})

			client['_onNodeFirmwareUpdateFinished'](
				{ id: 6 } as any,
				{
					success: false,
					status: 0,
					reInterview: false,
				} as any,
			)

			expect(node.firmwareUpdate).toBeUndefined()
			expect(node.availableFirmwareUpdates).to.deep.equal([sampleUpdate])
			expect(
				client['storeNodes'][6].availableFirmwareUpdates,
			).to.deep.equal([sampleUpdate])
			expect(putSpy).not.toHaveBeenCalled()
		})

		it('getAvailableFirmwareUpdates clears stale updates when stable check returns empty', async () => {
			const { client, putSpy } = createFirmwareClient({
				getAvailableFirmwareUpdates: vi.fn().mockResolvedValue([]),
			})
			const node = seedNode(client, 7, { updates: [sampleUpdate] })

			const result = await client.getAvailableFirmwareUpdates(7, {
				includePrereleases: false,
			})

			expect(result).to.deep.equal([])
			expect(node.availableFirmwareUpdates).to.deep.equal([])
			expect(
				client['storeNodes'][7].availableFirmwareUpdates,
			).to.deep.equal([])
			expect(putSpy).toHaveBeenCalledTimes(1)
		})

		it('getAvailableFirmwareUpdates drops downgrades when writing back availableFirmwareUpdates', async () => {
			const downgradeUpdate = {
				...sampleUpdate,
				version: '0.9.0',
				downgrade: true,
			}
			const { client } = createFirmwareClient({
				getAvailableFirmwareUpdates: vi
					.fn()
					.mockResolvedValue([downgradeUpdate, sampleUpdate]),
			})
			const node = seedNode(client, 12)

			const result = await client.getAvailableFirmwareUpdates(12, {
				includePrereleases: false,
			})

			expect(result).to.deep.equal([downgradeUpdate, sampleUpdate])
			expect(node.availableFirmwareUpdates).to.deep.equal([sampleUpdate])
			expect(
				client['storeNodes'][12].availableFirmwareUpdates,
			).to.deep.equal([sampleUpdate])
		})

		it('getAvailableFirmwareUpdates stores stable updates and excludes beta updates when includePrereleases is true', async () => {
			const prereleaseUpdate = {
				...sampleUpdate,
				version: '2.1.0-beta.1',
				channel: 'beta',
			}
			const { client, putSpy } = createFirmwareClient({
				getAvailableFirmwareUpdates: vi
					.fn()
					.mockResolvedValue([sampleUpdate, prereleaseUpdate]),
			})
			const node = seedNode(client, 8, {
				updates: [{ ...sampleUpdate, version: '1.5.0' }],
			})

			const result = await client.getAvailableFirmwareUpdates(8, {
				includePrereleases: true,
			})

			expect(result).to.deep.equal([sampleUpdate, prereleaseUpdate])
			expect(node.availableFirmwareUpdates).to.deep.equal([sampleUpdate])
			expect(
				client['storeNodes'][8].availableFirmwareUpdates,
			).to.deep.equal([sampleUpdate])
			expect(putSpy).toHaveBeenCalledTimes(1)
		})

		it('getAvailableFirmwareUpdates clears stale stable updates when includePrereleases is true and only beta updates are returned', async () => {
			const prereleaseUpdate = {
				...sampleUpdate,
				version: '2.1.0-beta.1',
				channel: 'beta',
			}
			const { client } = createFirmwareClient({
				getAvailableFirmwareUpdates: vi
					.fn()
					.mockResolvedValue([prereleaseUpdate]),
			})
			const node = seedNode(client, 11, {
				updates: [sampleUpdate],
				dismissed: { '2.0.0': true },
			})

			const result = await client.getAvailableFirmwareUpdates(11, {
				includePrereleases: true,
			})

			expect(result).to.deep.equal([prereleaseUpdate])
			expect(node.availableFirmwareUpdates).to.deep.equal([])
			expect(node.firmwareUpdatesDismissed).to.deep.equal({})
			expect(
				client['storeNodes'][11].availableFirmwareUpdates,
			).to.deep.equal([])
		})

		it('_onOTWFirmwareUpdateFinished clears controller availableFirmwareUpdates only on success without wiping dismissed updates or check time', () => {
			const { client, putSpy } = createFirmwareClient()
			const controllerNode = seedNode(client, 1, {
				updates: [sampleUpdate],
				dismissed: { '2.0.0': true },
			})

			client['_onOTWFirmwareUpdateFinished']({
				success: false,
				status: 0,
			} as any)
			expect(controllerNode.availableFirmwareUpdates).to.deep.equal([
				sampleUpdate,
			])
			expect(putSpy).not.toHaveBeenCalled()

			client['_onOTWFirmwareUpdateFinished']({
				success: true,
				status: 255,
			} as any)
			expect(controllerNode.availableFirmwareUpdates).to.deep.equal([])
			expect(controllerNode.firmwareUpdatesDismissed).to.deep.equal({
				'2.0.0': true,
			})
			expect(controllerNode.lastFirmwareUpdateCheck).toBe(100)
			expect(
				client['storeNodes'][1].availableFirmwareUpdates,
			).to.deep.equal([])
			expect(
				client['storeNodes'][1].firmwareUpdatesDismissed,
			).to.deep.equal({ '2.0.0': true })
			expect(client['storeNodes'][1].lastFirmwareUpdateCheck).toBe(100)
			expect(putSpy).toHaveBeenCalledTimes(1)
		})
	})

	describe('#provisionSmartStartNode()', () => {
		const dsk = '12345-12345-12345-12345-12345-12345-12345-12345'
		let client: ZwaveClient
		let provision: ReturnType<typeof vi.fn>

		beforeEach(() => {
			provision = vi.fn()
			client = Object.create(ZwaveClient.prototype) as ZwaveClient
			client['_driverConnected'] = true
			client['_driver'] = {
				controller: {
					getProvisioningEntry: () => undefined,
					provisionSmartStartNode: provision,
				},
				ready: true,
			} as any
		})

		it('adds a new LR-capable entry without protocol as inactive', async () => {
			const entry = await client.provisionSmartStartNode({
				dsk,
				securityClasses: [],
				supportedProtocols: [Protocols.ZWave, Protocols.ZWaveLongRange],
			})
			expect(entry.status).to.equal(ProvisioningEntryStatus.Inactive)
			expect(provision).toHaveBeenCalledWith(entry)
		})

		it('keeps an LR-capable entry active when a protocol is chosen', async () => {
			const entry = await client.provisionSmartStartNode({
				dsk,
				securityClasses: [],
				supportedProtocols: [Protocols.ZWave, Protocols.ZWaveLongRange],
				protocol: Protocols.ZWaveLongRange,
			})
			expect(entry.status).to.equal(undefined)
			expect(provision).toHaveBeenCalledWith(entry)
		})

		it('keeps an LR-capable entry active when classic is chosen', async () => {
			const entry = await client.provisionSmartStartNode({
				dsk,
				securityClasses: [],
				supportedProtocols: [Protocols.ZWave, Protocols.ZWaveLongRange],
				protocol: Protocols.ZWave,
			})
			expect(entry.status).to.equal(undefined)
			expect(provision).toHaveBeenCalledWith(entry)
		})

		it('keeps an entry without LR support active', async () => {
			const entry = await client.provisionSmartStartNode({
				dsk,
				securityClasses: [],
				supportedProtocols: [Protocols.ZWave],
			})
			expect(entry.status).to.equal(undefined)
			expect(provision).toHaveBeenCalledWith(entry)
		})
	})

	/** A ready client whose driver knows the given nodes */
	function createNeighborsClient(
		nodes: { id: number; neighbors?: number[] }[],
		controller: Record<string, unknown>,
	) {
		const client = createClient()
		client['_driverConnected'] = true
		client['_nodes'] = new Map(nodes.map((n) => [n.id, n])) as any
		client['_driver'] = {
			controller: {
				nodes: new Map(
					nodes.map((n) => [n.id, { protocol: Protocols.ZWave }]),
				),
				...controller,
			},
			ready: true,
		} as any
		client['logNode'] = vi.fn()
		return client
	}

	describe('#getNodeNeighbors()', () => {
		let client: ZwaveClient
		let getNodeNeighbors: ReturnType<typeof vi.fn>
		let node: { id: number; neighbors?: number[] }

		beforeEach(() => {
			getNodeNeighbors = vi.fn().mockResolvedValue([1, 3])
			node = { id: 2 }
			client = createNeighborsClient([node], { getNodeNeighbors })
			client['emitNodeUpdate'] = vi.fn()
		})

		it('returns no neighbors for a node the driver does not know', async () => {
			expect(await client.getNodeNeighbors(9)).to.deep.equal([])
			expect(getNodeNeighbors).not.toHaveBeenCalled()
			expect(client['logNode']).toHaveBeenCalledWith(
				9,
				'warn',
				expect.stringContaining('node not found'),
			)
		})

		it('asks the controller for a known node', async () => {
			expect(await client.getNodeNeighbors(2)).to.deep.equal([1, 3])
			expect(getNodeNeighbors).toHaveBeenCalledWith(2)
			expect(node.neighbors).to.deep.equal([1, 3])
			expect(client['emitNodeUpdate']).toHaveBeenCalledWith(node, {
				neighbors: [1, 3],
			})
		})
	})

	describe('#refreshNeighbors()', () => {
		let client: ZwaveClient
		let toggleRF: ReturnType<typeof vi.fn>
		let getNodeNeighbors: ReturnType<typeof vi.fn>

		beforeEach(() => {
			vi.useFakeTimers()
			toggleRF = vi.fn().mockResolvedValue(true)
			getNodeNeighbors = vi.fn((id: number) =>
				Promise.resolve(id === 2 ? [1, 3] : [1, 2]),
			)
			client = createNeighborsClient(
				[{ id: 2 }, { id: 3, neighbors: [1] }],
				{ getNodeNeighbors, toggleRF },
			)
			client['sendToSocket'] = vi.fn()
		})

		afterEach(() => {
			vi.useRealTimers()
		})

		it('reads every node and toggles the radio off and on', async () => {
			expect(await client.refreshNeighbors()).toEqual({
				2: [1, 3],
				3: [1, 2],
			})
			expect(toggleRF.mock.calls).toEqual([[false], [true]])
		})

		it('emits a partial nodeUpdated per node', async () => {
			await client.refreshNeighbors()
			expect(vi.mocked(client['sendToSocket']).mock.calls).toEqual([
				[socketEvents.nodeUpdated, { id: 2, neighbors: [1, 3] }, true],
				[socketEvents.nodeUpdated, { id: 3, neighbors: [1, 2] }, true],
			])
		})

		it('keeps the old neighbors of a node that cannot be read', async () => {
			getNodeNeighbors.mockImplementation((id: number) =>
				id === 3
					? Promise.reject(new Error('read failed'))
					: Promise.resolve([1, 3]),
			)
			expect(await client.refreshNeighbors()).toEqual({
				2: [1, 3],
				3: [1],
			})
			expect(client['sendToSocket']).toHaveBeenCalledTimes(1)
		})

		it('turns the radio back on when the refresh fails', async () => {
			client.getNodeNeighbors = vi
				.fn()
				.mockRejectedValue(new Error('refresh failed'))
			await expect(client.refreshNeighbors()).rejects.toThrow(
				'refresh failed',
			)
			expect(toggleRF).toHaveBeenLastCalledWith(true)
		})
	})

	describe('#scheduled checks', () => {
		const clients: ZwaveClient[] = []

		afterEach(() => {
			// a regressed guard would leave a real 23-25h timer armed
			for (const client of clients) {
				clearTimeout(client['updatesCheckTimeout'])
				clearTimeout(client['firmwareUpdateCheckTimeout'])
			}
			clients.length = 0
			vi.restoreAllMocks()
		})

		const cases = [
			{
				name: 'config',
				method: '_scheduledConfigCheck',
				check: 'checkForConfigUpdates',
				timeout: 'updatesCheckTimeout',
			},
			{
				name: 'firmware',
				method: '_scheduledFirmwareUpdateCheck',
				check: 'checkAllNodesFirmwareUpdates',
				timeout: 'firmwareUpdateCheckTimeout',
			},
		] as const

		type Outcome = 'resolves' | 'rejects'

		const casesByOutcome = cases.flatMap((c) =>
			(['resolves', 'rejects'] as const).map((outcome) => ({
				...c,
				outcome,
			})),
		)

		function createScheduledClient(check: (typeof cases)[number]['check']) {
			const client = createConstructedClient()
			client['_driver'] = { destroy: vi.fn() } as any
			clients.push(client)

			let resolveCheck: () => void
			let rejectCheck: (error: Error) => void
			client[check] = () =>
				new Promise<void>((resolve, reject) => {
					resolveCheck = resolve
					rejectCheck = reject
				})
			const finishCheck = (outcome: Outcome = 'resolves') =>
				outcome === 'rejects'
					? rejectCheck(new Error('check failed'))
					: resolveCheck()
			return { client, finishCheck }
		}

		it.each(casesByOutcome)(
			'$name check does not arm a timer when close() runs while it is in flight ($outcome)',
			async ({ method, check, timeout, outcome }) => {
				const { client, finishCheck } = createScheduledClient(check)

				const pending = client[method]()
				await client.close()
				finishCheck(outcome)
				await pending

				expect(client[timeout]).toBeFalsy()
			},
		)

		it.each(cases)(
			'$name check does not arm a timer when it settles while close() is still tearing down the driver',
			async ({ method, check, timeout }) => {
				const { client, finishCheck } = createScheduledClient(check)
				let finishDestroy: () => void
				client['_driver'] = {
					destroy: () =>
						new Promise<void>((resolve) => {
							finishDestroy = resolve
						}),
				} as any

				const pending = client[method]()
				const closing = client.close()
				// `closed` is set, `_driver` is not nulled yet
				finishCheck()
				await pending
				finishDestroy()
				await closing

				expect(client[timeout]).toBeFalsy()
			},
		)

		it.each(cases)(
			'$name check does not arm a timer when the driver restarts while it is in flight',
			async ({ method, check, timeout }) => {
				const { client, finishCheck } = createScheduledClient(check)

				const pending = client[method]()
				// what restart() does, with a new driver instead of connect()
				await client.close(true)
				client.init()
				client['_driver'] = { destroy: vi.fn() } as any
				finishCheck()
				await pending

				expect(client[timeout]).toBeFalsy()
			},
		)

		it.each(casesByOutcome)(
			'$name check arms the next timer when it completes normally ($outcome)',
			async ({ method, check, timeout, outcome }) => {
				const { client, finishCheck } = createScheduledClient(check)

				const pending = client[method]()
				finishCheck(outcome)
				await pending

				expect(client[timeout]).toBeTruthy()
			},
		)

		it.each(cases)(
			'$name check clears the previous timer when it runs again on the same driver',
			async ({ method, check, timeout }) => {
				const { client, finishCheck } = createScheduledClient(check)

				const first = client[method]()
				finishCheck()
				await first
				const previous = client[timeout]

				const clearSpy = vi.spyOn(globalThis, 'clearTimeout')
				const second = client[method]()
				finishCheck()
				await second

				expect(clearSpy).toHaveBeenCalledWith(previous)
			},
		)
	})

	describe('#socket emits', () => {
		const nextTick = () =>
			new Promise<void>((resolve) => process.nextTick(resolve))

		let client: ZwaveClient
		let to: ReturnType<typeof vi.fn>
		let except: ReturnType<typeof vi.fn>
		let emit: ReturnType<typeof vi.fn>

		function joinRooms(rooms: Record<string, string[]>) {
			client['socket'] = {
				sockets: {
					adapter: {
						rooms: new Map(
							Object.entries(rooms).map(([r, ids]) => [
								r,
								new Set(ids),
							]),
						),
					},
				},
				to,
			} as any
		}

		const valueId = { id: '2-37-0-currentValue', nodeId: 2 } as any

		beforeEach(() => {
			emit = vi.fn()
			except = vi.fn(() => ({ emit }))
			to = vi.fn(() => ({ emit, except }))
			client = createClient()
			client['_driver'] = { controller: { nodes: new Map() } } as any
			client['_nodeToGroups'] = new Map()
		})

		it('emits no value update when no socket is in the values channel', async () => {
			// Put the only socket in the debug channel
			joinRooms({ debug: ['a'] })

			// Change a value
			client.emitValueChanged(valueId, {} as any, true)
			await nextTick()

			// No room gets an emit
			expect(to).not.toHaveBeenCalled()
		})

		it('sends a value update to the values channel', async () => {
			// Put a socket in the values channel
			joinRooms({ values: ['a'] })

			// Change a value
			client.emitValueChanged(valueId, {} as any, true)
			await nextTick()

			// The values channel gets the value update
			expect(to).toHaveBeenCalledWith('values')
			expect(emit).toHaveBeenCalledWith('VALUE_UPDATED', valueId)
		})

		it('sends a value update only to sockets outside the nodes channel when the full node follows', async () => {
			// Put socket a in both channels and socket b only in the values channel
			joinRooms({ values: ['a', 'b'], nodes: ['a'] })

			// Change a value that the full node follows
			client.emitValueChanged(valueId, {} as any, true, true)
			await nextTick()

			// The value update goes to the values channel minus the nodes channel
			expect(to).toHaveBeenCalledWith('values')
			expect(except).toHaveBeenCalledWith('nodes')
			expect(emit).toHaveBeenCalledWith('VALUE_UPDATED', valueId)

			// Keep only socket a in both channels
			emit.mockClear()
			joinRooms({ values: ['a'], nodes: ['a'] })

			// Change the value again
			client.emitValueChanged(valueId, {} as any, true, true)
			await nextTick()

			// No value update is emitted
			expect(emit).not.toHaveBeenCalled()
		})

		describe('when a node becomes ready', () => {
			let sent: { event: string; data: any; to: string[] }[]
			let node: any
			let targetValue: any

			// Read the rooms when the emit runs, like socket.io does
			function recipients(room: string, except?: string) {
				const rooms = client['socket'].sockets.adapter.rooms
				const excluded = rooms.get(except) ?? new Set()
				return [...(rooms.get(room) ?? [])].filter(
					(id) => !excluded.has(id),
				)
			}

			function onNodeReady() {
				client['_onNodeReady']({
					id: 2,
					isControllerNode: true,
					getDefinedValueIDs: () => [{}],
					supportsCC: () => false,
					hasDeviceConfigChanged: () => false,
					commandClasses: {
						'Schedule Entry Lock': { isSupported: () => false },
					},
				} as any)
			}

			beforeEach(() => {
				sent = []
				to.mockImplementation((room: string) => ({
					emit: (event: string, data: any) =>
						sent.push({ event, data, to: recipients(room) }),
					except: (except: string) => ({
						emit: (event: string, data: any) =>
							sent.push({
								event,
								data,
								to: recipients(room, except),
							}),
					}),
				}))

				node = { id: 2, values: {} }
				targetValue = {
					id: '2-37-0-targetValue',
					nodeId: 2,
					writeable: true,
				}
				client['_nodes'] = new Map([[2, node]])
				client['_devices'] = {}
				client['_addValue'] = vi.fn(() => {
					node.values['37-0-targetValue'] = targetValue
					return { valueId: targetValue, updated: false }
				}) as any
				for (const stub of [
					'_dumpNode',
					'subscribeObservers',
					'getGroups',
					'_checkConfigurationTemplates',
					'zwaveNodeToJSON',
					'logNode',
				]) {
					client[stub] = vi.fn()
				}
				client['_supportedAccessControlEndpointIndices'] = () => []
			})

			it('sends the node only to the nodes channel and its values only to the other sockets', async () => {
				// Put socket a in both channels and socket b only in the values channel
				joinRooms({ values: ['a', 'b'], nodes: ['a'] })

				// Mark the node ready
				onNodeReady()
				await nextTick()

				// Socket b gets the value and socket a gets the node
				expect(sent.map(({ event, to }) => ({ event, to }))).toEqual([
					{ event: 'VALUE_UPDATED', to: ['b'] },
					{ event: 'NODE_UPDATED', to: ['a'] },
				])

				// Both updates carry the same value object
				expect(sent[0].data).toBe(targetValue)
				expect(sent[1].data.values['37-0-targetValue']).toBe(
					targetValue,
				)
			})

			it('sends only the node to a socket that joins the nodes channel before the emits run', async () => {
				// Put the socket only in the values channel
				joinRooms({ values: ['a'] })

				// Mark the node ready and join the nodes channel before the emits run
				onNodeReady()
				client['socket'].sockets.adapter.rooms.set(
					'nodes',
					new Set(['a']),
				)
				await nextTick()

				// The socket gets the node and no value update
				expect(sent.map(({ event, to }) => ({ event, to }))).toEqual([
					{ event: 'NODE_UPDATED', to: ['a'] },
				])
			})
		})
	})

	describe('#node events', () => {
		const zwaveNode = { id: 2, name: 'Sensor' } as any
		const valueArgs = { commandClass: 37, newValue: true } as any
		const stats = { commandsRX: 1 } as any
		const notificationArgs = {
			label: 'Home Security',
			eventLabel: 'Motion detection',
		} as any

		const cases: {
			eventName: string
			trigger: (client: ZwaveClient) => void
			extraArgs: unknown[]
		}[] = [
			{
				eventName: 'node value updated',
				trigger: (client) =>
					client['_onNodeValueUpdated'](zwaveNode, valueArgs),
				extraArgs: [valueArgs],
			},
			{
				eventName: 'statistics updated',
				trigger: (client) =>
					client['_onNodeStatisticsUpdated'](zwaveNode, stats),
				extraArgs: [stats],
			},
			{
				eventName: 'node notification',
				trigger: (client) =>
					client['_onNodeNotification'](
						{ nodeId: 2, tryGetNode: () => zwaveNode } as any,
						CommandClasses.Notification,
						notificationArgs,
					),
				extraArgs: [CommandClasses.Notification, notificationArgs],
			},
		]

		let client: ZwaveClient
		let buildPayload: ReturnType<typeof vi.spyOn>

		beforeEach(() => {
			client = createConstructedClient()
			vi.spyOn(client as any, 'logNode').mockReturnValue(undefined)
			vi.spyOn(client as any, '_updateValue').mockReturnValue(undefined)
			buildPayload = vi.spyOn(client as any, 'zwaveNodeToJSON')
		})

		afterEach(() => {
			vi.restoreAllMocks()
		})

		it.each(cases)(
			'builds no node payload for $eventName while nobody listens',
			({ trigger }) => {
				trigger(client)

				expect(buildPayload).not.toHaveBeenCalled()
			},
		)

		it.each(cases)(
			'sends the node payload and driver arguments of $eventName to a listener added at runtime',
			({ eventName, trigger, extraArgs }) => {
				// Handle a report before anyone listens
				trigger(client)

				// Attach a listener like a plugin does at runtime
				const listener = vi.fn()
				client.on('event', listener)
				trigger(client)

				expect(buildPayload).toHaveBeenCalledTimes(1)
				const payload = buildPayload.mock.results[0].value
				expect(listener.mock.calls).toEqual([
					['node', eventName, payload, ...extraArgs],
				])
				// The raw driver node would pass the comparison above
				expect(listener.mock.calls[0][2]).toBe(payload)
			},
		)
	})

	describe('#driverFunction() cache', () => {
		let client: ZwaveClient

		beforeEach(() => {
			client = createClient()
			client['driverFunctionCache'] = []
			client['nextSnippetId'] = 0
			client['_driver'] = {
				controller: { nodes: new Map() },
				ready: true,
			} as any
			client['_driverConnected'] = true
		})

		it('keeps at most MAX_CACHED_SNIPPETS snippets with unique names', async () => {
			const total = MAX_CACHED_SNIPPETS * 4
			for (let i = 0; i < total; i++) {
				await client.driverFunction(`return ${i}`)
			}
			const cached = client.cacheSnippets
			expect(cached.length).toBe(MAX_CACHED_SNIPPETS)
			const names = cached.map((s) => s.name)
			expect(new Set(names).size).toBe(names.length)
			expect(cached[0].content).toBe(
				`return ${total - MAX_CACHED_SNIPPETS}`,
			)
			expect(cached[MAX_CACHED_SNIPPETS - 1].content).toBe(
				`return ${total - 1}`,
			)
		})

		it('evicts the oldest snippet only once the cap is exceeded', async () => {
			for (let i = 0; i < MAX_CACHED_SNIPPETS; i++) {
				await client.driverFunction(`return ${i}`)
			}
			expect(client.cacheSnippets.length).toBe(MAX_CACHED_SNIPPETS)
			expect(client.cacheSnippets[0].content).toBe('return 0')

			await client.driverFunction(`return ${MAX_CACHED_SNIPPETS}`)
			expect(client.cacheSnippets.length).toBe(MAX_CACHED_SNIPPETS)
			expect(client.cacheSnippets[0].content).toBe('return 1')
		})

		it('gives evicted code a new name when it runs again', async () => {
			for (let i = 0; i <= MAX_CACHED_SNIPPETS; i++) {
				await client.driverFunction(`return ${i}`)
			}
			await client.driverFunction('return 0')
			const cached = client.cacheSnippets
			expect(cached.length).toBe(MAX_CACHED_SNIPPETS)
			expect(cached[cached.length - 1]).to.deep.equal({
				name: `CACHED_${MAX_CACHED_SNIPPETS + 1}`,
				content: 'return 0',
			})
		})

		it('keeps code that runs again when the cap is exceeded', async () => {
			for (let i = 0; i < MAX_CACHED_SNIPPETS; i++) {
				await client.driverFunction(`return ${i}`)
			}
			await client.driverFunction('return 0')
			await client.driverFunction(`return ${MAX_CACHED_SNIPPETS}`)
			const contents = client.cacheSnippets.map((s) => s.content)
			expect(contents).toContain('return 0')
			expect(contents).not.toContain('return 1')
		})

		it('moves code that runs again to the newest position', async () => {
			await client.driverFunction('return 1')
			await client.driverFunction('return 2')
			await client.driverFunction('return 1')
			expect(client.cacheSnippets).to.deep.equal([
				{ name: 'CACHED_1', content: 'return 2' },
				{ name: 'CACHED_0', content: 'return 1' },
			])
		})
	})

	describe('#driverReady', () => {
		let client: ZwaveClient
		let driver: { ready: boolean }

		beforeEach(() => {
			driver = { ready: true }
			client = createClient()
			client['_driverConnected'] = true
			client['closed'] = false
			client['_driver'] = driver as any
		})

		it('is false while the driver reports not ready and true once it reports ready again', () => {
			// Let the driver tear down its controller
			driver.ready = false
			expect(client.driverReady).toBe(false)

			// Let the driver finish the new controller interview
			driver.ready = true
			expect(client.driverReady).toBe(true)
		})

		it('keeps the health status up while the driver reports not ready', () => {
			driver.ready = false

			expect(client.getStatus()).toMatchObject({
				driverReady: false,
				status: true,
			})
		})

		it('lets the restart API call through while the driver reports not ready', async () => {
			const restart = vi.spyOn(client, 'restart').mockResolvedValue()
			driver.ready = false

			const result = await client.callApi('restart')

			expect(result.success).toBe(true)
			expect(restart).toHaveBeenCalledTimes(1)
		})

		it('rejects a stop of the inclusion while the driver reports not ready', async () => {
			driver.ready = false

			// The inclusion timeout only handles a rejection
			await expect(client.stopInclusion()).rejects.toThrow()
		})

		it('schedules no next value poll while the driver reports not ready', async () => {
			client['pollIntervals'] = {}
			const pollValue = vi
				.spyOn(client, 'pollValue')
				.mockRejectedValue(new Error('The controller is not ready'))
			const valueId = {
				nodeId: 2,
				commandClass: 37,
				endpoint: 0,
				property: 'currentValue',
			}

			// Run a due poll after the driver tore down its controller
			driver.ready = false
			await expect(
				client['_tryPoll'](valueId as any, 10),
			).resolves.toBeUndefined()

			expect(pollValue).toHaveBeenCalledTimes(1)
			expect(client['pollIntervals']).toEqual({})
		})
	})

	describe('#broadcast node values', () => {
		let client: ZwaveClient
		let driver: { ready: boolean; [key: string]: any }
		let getDefinedValueIDs: ReturnType<typeof vi.fn>

		beforeEach(() => {
			vi.useFakeTimers({ now: 0 })
			getDefinedValueIDs = vi.fn(() => [
				{
					commandClass: 37,
					endpoint: 0,
					property: 'targetValue',
					ccVersion: 2,
					metadata: {
						type: 'boolean',
						readable: false,
						writeable: true,
						label: 'targetValue',
					},
				},
			])
			client = createClient()
			client['_nodes'] = new Map()
			client['_virtualNodes'] = new Map()
			client['_driverConnected'] = true
			client['closed'] = false
			driver = {
				controller: {
					getBroadcastNode: vi.fn(() => ({ getDefinedValueIDs })),
					supportsLongRange: false,
					nodes: new Map(),
				},
				ready: true,
			}
			client['_driver'] = driver as any
			client['_createBroadcastNodes']()
		})

		afterEach(() => {
			vi.useRealTimers()
		})

		it('skips a throttled broadcast rebuild that runs after the driver shut down', async () => {
			// Let the driver shutdown clear its ready flag
			driver.shutdown = vi.fn(() => {
				driver.ready = false
				return Promise.resolve(true)
			})

			// Shut down while the throttle holds back a rebuild
			client['_updateBroadcastNodeValues']()
			await client.shutdownZwaveAPI()

			// Only the initial build read the values
			vi.advanceTimersByTime(1000)
			expect(getDefinedValueIDs).toHaveBeenCalledTimes(1)
		})

		it('skips a throttled broadcast rebuild that runs while an NVM restore restarts the controller', async () => {
			// Let the NVM restore tear down the controller like its soft reset does
			driver.controller.restoreNVM = vi.fn(() => {
				driver.ready = false
				return Promise.resolve()
			})

			// Restore while the throttle holds back a rebuild
			client['_updateBroadcastNodeValues']()
			await client.restoreNVM(new Uint8Array(1))

			// Only the initial build read the values
			vi.advanceTimersByTime(1000)
			expect(getDefinedValueIDs).toHaveBeenCalledTimes(1)
		})
	})

	describe('#background RSSI points', () => {
		const HOUR = 60 * 60 * 1000
		let client: ZwaveClient
		let sendToSocket: ReturnType<typeof vi.fn>

		beforeEach(() => {
			client = createClient()
			client['_nodes'] = new Map([[1, { id: 1 } as any]])
			client['_driver'] = { controller: { ownNodeId: 1 } } as any
			sendToSocket = vi.fn()
			client['sendToSocket'] = sendToSocket as any
		})

		function updateStatistics(timestamp?: number) {
			client['_onControllerStatisticsUpdated']({
				messagesTX: 1,
				messagesRX: 1,
				backgroundRSSI:
					timestamp === undefined ? undefined : { timestamp },
			} as any)
		}

		function timestamps() {
			return client.nodes.get(1).bgRSSIPoints?.map((p) => p.timestamp)
		}

		it('adds one point per measurement when several statistics updates repeat it', () => {
			for (const timestamp of [1000, 1000, 1000, 31000, 31000]) {
				updateStatistics(timestamp)
			}

			expect(timestamps()).toEqual([1000, 31000])
			// Browsers still need the other statistics of every update
			expect(sendToSocket).toHaveBeenCalledTimes(5)
		})

		it('adds no point before the first measurement', () => {
			updateStatistics()

			expect(timestamps()).toBeUndefined()
		})

		it('removes every point older than 3 hours when a new measurement arrives', () => {
			updateStatistics(0)
			updateStatistics(HOUR)
			updateStatistics(2 * HOUR)

			// The point from hour 2 is exactly 3 hours old now
			updateStatistics(5 * HOUR)
			expect(timestamps()).toEqual([2 * HOUR, 5 * HOUR])

			// Skip measurements for longer than the whole time span
			updateStatistics(24 * HOUR)
			expect(timestamps()).toEqual([24 * HOUR])
		})
	})
})
