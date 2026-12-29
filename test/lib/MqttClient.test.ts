import { describe, it, expect, vi } from 'vitest'
import { connect, ErrorWithSubackPacket, type IConnackPacket } from 'mqtt'
import MqttClient from '../../api/lib/MqttClient.ts'
import { module } from '../../api/lib/logger.ts'

vi.mock('mqtt', async (importOriginal) => ({
	...(await importOriginal<object>()),
	connect: vi.fn(() => ({ on: vi.fn() })),
}))

const connack = (sessionPresent: boolean): IConnackPacket => ({
	cmd: 'connack',
	sessionPresent,
})

describe('#MqttClient', () => {
	const setup = () => {
		const client = new MqttClient({ disabled: true } as any, false)
		const publish = vi.fn()
		client['config'] = { prefix: 'zwave', qos: 1, retain: true } as any
		client['client'] = { publish } as any
		return { client, publish }
	}

	describe('#publish()', () => {
		it('sends data as JSON', () => {
			const { client, publish } = setup()
			client.publish('a/b', '')
			expect(publish.mock.calls[0].slice(0, 3)).to.deep.equal([
				'zwave/a/b',
				'""',
				{ qos: 1, retain: true },
			])
		})
	})

	describe('#publishEmpty()', () => {
		it('sends a zero-length payload', () => {
			const { client, publish } = setup()
			client.publishEmpty(
				'config',
				{ qos: 0, retain: true },
				'homeassistant',
			)
			expect(publish.mock.calls[0].slice(0, 3)).to.deep.equal([
				'homeassistant/config',
				'',
				{ qos: 0, retain: true },
			])
		})
	})

	describe('#subscribe()', () => {
		const topic = 'homeassistant/status'
		const options = { addPrefix: false, qos: 1 as const }

		const setupSubscribe = (err: Error | null) => {
			const { client } = setup()
			client['client'] = {
				connected: true,
				subscribe: vi.fn((t, _opts, cb) =>
					cb(err, [{ topic: t, qos: 1 }]),
				),
			} as any
			return client
		}

		const denied = new ErrorWithSubackPacket(
			'Subscribe error: Unspecified error',
			{ cmd: 'suback', granted: [128] },
		)

		const requests = (client: MqttClient, t: string) => {
			const { subscribe } = client['client'] as any
			return subscribe.mock.calls.filter(([sent]) => sent === t).length
		}

		it('does not retry a denied subscription', async () => {
			const error = vi.spyOn(module('Mqtt'), 'error')
			const client = setupSubscribe(denied)
			client['toSubscribe'].set(topic, options)
			await expect(client.subscribe(topic, { ...options })).rejects.toBe(
				denied,
			)
			await client['_retrySubscribe']()
			expect(requests(client, topic)).toBe(1)
			expect(error).toHaveBeenCalledExactlyOnceWith(
				expect.stringContaining('Not retrying until the next connect'),
			)
			error.mockRestore()
		})

		it('requests a denied topic once per connect', async () => {
			const client = setupSubscribe(denied)
			vi.spyOn(client, 'publishVersion').mockReturnValue(undefined)
			vi.spyOn(client, 'updateClientStatus').mockReturnValue(undefined)
			await expect(client.subscribe('+/+/+')).rejects.toBe(denied)
			await client['_onConnect'](connack(false))
			expect(requests(client, 'zwave/+/+/+/set')).toBe(2)
			await client['_onConnect'](connack(true))
			expect(requests(client, 'zwave/+/+/+/set')).toBe(3)
		})

		it.each([
			['again on a new session', false, 2],
			['only once on a resumed session', true, 1],
		])(
			'requests a granted topic %s',
			async (_name, sessionPresent, times) => {
				const client = setupSubscribe(null)
				vi.spyOn(client, 'publishVersion').mockReturnValue(undefined)
				vi.spyOn(client, 'updateClientStatus').mockReturnValue(
					undefined,
				)
				await client.subscribe('+/+/+')
				await client['_onConnect'](connack(sessionPresent))
				expect(requests(client, 'zwave/+/+/+/set')).toBe(times)
			},
		)

		it('keeps queued topics when retrying while disconnected', async () => {
			const client = setupSubscribe(null)
			client['client'].connected = false
			client['toSubscribe'].set(topic, { ...options })
			await client['_retrySubscribe']()
			clearTimeout(client['retrySubTimeout'])
			expect([...client['toSubscribe'].keys()]).toEqual([topic])
		})

		it.each([
			['a plain error', new Error('client disconnecting')],
			[
				// mqtt.js reports this as ErrorWithSubackPacket with no packet
				'a connection closed before the SUBACK',
				new ErrorWithSubackPacket('Connection closed', undefined),
			],
		])('queues the topic for retry on %s', async (_name, err) => {
			const client = setupSubscribe(err)
			await expect(client.subscribe(topic, { ...options })).rejects.toBe(
				err,
			)
			expect([...client['toSubscribe'].keys()]).toEqual([topic])
		})

		it('does not schedule a retry once closed', async () => {
			const client = setupSubscribe(null)
			client['client'].connected = false
			client['closed'] = true
			client['toSubscribe'].set(topic, { ...options })
			await client['_retrySubscribe']()
			expect(client['retrySubTimeout']).toBeFalsy()
		})

		it('removes a granted topic from the retry queue', async () => {
			const client = setupSubscribe(null)
			client['toSubscribe'].set(topic, options)
			await client.subscribe(topic, { ...options })
			expect(client['toSubscribe'].size).toBe(0)
		})
	})

	it('disables the mqtt.js resubscribe', async () => {
		new MqttClient({ name: 'test', host: 'localhost' } as any, false)
		await vi.waitFor(() => expect(connect).toHaveBeenCalled())
		expect(vi.mocked(connect).mock.lastCall[1]).toMatchObject({
			resubscribe: false,
		})
	})

	describe('#_onConnect()', () => {
		it.each([
			[true, 1],
			[false, 0],
		])(
			'with discovery %s subscribes to homeassistant/status %i time(s)',
			async (hassDiscovery, times) => {
				const client = new MqttClient(
					{ disabled: true } as any,
					hassDiscovery,
				)
				const subscribe = vi
					.spyOn(client, 'subscribe')
					.mockResolvedValue(undefined)
				await client['_onConnect'](connack(false))
				const topics = subscribe.mock.calls.map(([t]) => t)
				expect(
					topics.filter((t) => t === 'homeassistant/status'),
				).toHaveLength(times)
			},
		)
	})
})
