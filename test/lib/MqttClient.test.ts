import { describe, it, expect, vi } from 'vitest'
import { ErrorWithSubackPacket } from 'mqtt'
import MqttClient from '../../api/lib/MqttClient.ts'

describe('#MqttClient', () => {
	const setup = () => {
		const client = new MqttClient({ disabled: true } as any)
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

		it('does not queue a denied subscription again', async () => {
			const client = setupSubscribe(
				new ErrorWithSubackPacket(
					'Subscribe error: Unspecified error',
					{ cmd: 'suback', granted: [128] },
				),
			)
			client['toSubscribe'].set(topic, options)
			await client.subscribe(topic, { ...options })
			expect(client['toSubscribe'].size).toBe(0)
		})

		it.each([
			['a plain error', new Error('client disconnecting')],
			[
				// mqtt.js wraps this one too, without a packet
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

		it('removes a granted topic from the retry queue', async () => {
			const client = setupSubscribe(null)
			client['toSubscribe'].set(topic, options)
			await client.subscribe(topic, { ...options })
			expect(client['toSubscribe'].size).toBe(0)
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
				await client['_onConnect']()
				const topics = subscribe.mock.calls.map(([t]) => t)
				expect(
					topics.filter((t) => t === 'homeassistant/status'),
				).toHaveLength(times)
				// broadcast, api and multicast actions
				expect(topics).toHaveLength(times + 3)
			},
		)
	})
})
