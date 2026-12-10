import { randomBytes } from 'node:crypto'
import type { Server as HttpServer } from 'node:http'
import { createServer } from 'node:http'
import type { AddressInfo, Server as NetServer, Socket } from 'node:net'
import {
	connect as netConnect,
	createServer as createNetServer,
} from 'node:net'
import { io as ioClient } from 'socket.io-client'
import { afterEach, describe, expect, it } from 'vitest'
import SocketManager from '../../api/lib/SocketManager.ts'

const BYTES_PER_SECOND = 20_000
const TICK_MS = 100
const BYTES_PER_TICK = (BYTES_PER_SECOND * TICK_MS) / 1000
// engine.io's default upgradeTimeout, which the fix raises
const DEFAULT_UPGRADE_TIMEOUT = 10_000
// As base64 this grows to 240 kB: 12 s at BYTES_PER_SECOND, past the default
const PAYLOAD_BYTES = 180_000

/** TCP proxy capping server->client throughput, like a slow ingress path */
function throttledProxy(targetPort: number): Promise<NetServer> {
	const proxy = createNetServer((client: Socket) => {
		const upstream = netConnect(targetPort, '127.0.0.1')
		client.pipe(upstream)

		// upstream is paused while a buffer drains, so one slot is enough
		let pending: Buffer | undefined
		let upstreamClosed = false
		const pump = () => {
			if (!pending?.length) {
				pending = undefined
				if (upstreamClosed) client.end()
				else upstream.resume()
				return
			}
			client.write(pending.subarray(0, BYTES_PER_TICK))
			pending = pending.subarray(BYTES_PER_TICK)
			setTimeout(pump, TICK_MS)
		}
		upstream.on('data', (buf: Buffer) => {
			pending = buf
			upstream.pause()
			pump()
		})
		// The server can close mid-drain; flush what is left before ending
		upstream.on('close', () => {
			upstreamClosed = true
			if (!pending) client.end()
		})
		client.on('close', () => upstream.destroy())
		client.on('error', () => {})
		upstream.on('error', () => {})
	})
	return new Promise((resolve) =>
		proxy.listen(0, '127.0.0.1', () => resolve(proxy)),
	)
}

function serverPort(server: HttpServer | NetServer): number {
	return (server.address() as AddressInfo).port
}

describe('SocketManager', () => {
	const cleanups: (() => Promise<void> | void)[] = []

	afterEach(async () => {
		for (const cleanup of cleanups.splice(0).reverse()) {
			await cleanup()
		}
	})

	it('upgrades to websocket after an init ack that keeps polling busy past 10 s', async () => {
		// The Node client sends no Accept-Encoding, so polling replies are not gzipped
		const payload = randomBytes(PAYLOAD_BYTES).toString('base64')

		const server = createServer()
		await new Promise<void>((resolve) =>
			server.listen(0, '127.0.0.1', resolve),
		)
		cleanups.push(() => new Promise((resolve) => server.close(resolve)))

		const socketManager = new SocketManager()
		socketManager.bindServer(server)
		cleanups.push(
			() => new Promise((resolve) => socketManager.io.close(resolve)),
		)
		socketManager.io.on('connection', (socket) => {
			socket.on('init', (_data, cb: (state: string) => void) =>
				cb(payload),
			)
		})

		const proxy = await throttledProxy(serverPort(server))
		cleanups.push(() => new Promise((resolve) => proxy.close(resolve)))

		const client = ioClient(`http://127.0.0.1:${serverPort(proxy)}`, {
			reconnection: false,
		})
		cleanups.push(() => {
			client.close()
		})

		const disconnects: string[] = []
		client.on('disconnect', (reason) => disconnects.push(reason))

		// Fail on a dropped probe with its reason instead of the test timeout
		const upgraded = new Promise<number>((resolve, reject) => {
			client.io.on('open', () => {
				const start = Date.now()
				client.io.engine.on('upgrade', () =>
					resolve(Date.now() - start),
				)
				client.io.engine.on('upgradeError', reject)
			})
		})
		// Handled by the await below; avoids an unhandled rejection meanwhile
		upgraded.catch(() => {})

		const init = await new Promise<{ state: string; elapsed: number }>(
			(resolve) => {
				client.on('connect', () => {
					const start = Date.now()
					client.emit('init', true, (state: string) =>
						resolve({ state, elapsed: Date.now() - start }),
					)
				})
			},
		)

		expect(init.state.length).toBe(payload.length)
		// The default upgradeTimeout would have dropped the probe by now
		expect(init.elapsed).toBeGreaterThan(DEFAULT_UPGRADE_TIMEOUT)
		expect(await upgraded).toBeGreaterThan(DEFAULT_UPGRADE_TIMEOUT)
		expect(client.io.engine.transport.name).toBe('websocket')
		expect(disconnects).toEqual([])
	}, 30_000)
})
