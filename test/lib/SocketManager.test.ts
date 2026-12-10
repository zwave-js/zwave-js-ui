import { randomBytes } from 'node:crypto'
import type { Server as HttpServer } from 'node:http'
import { createServer } from 'node:http'
import type { AddressInfo, Server as NetServer, Socket } from 'node:net'
import {
	connect as netConnect,
	createServer as createNetServer,
} from 'node:net'
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client'
import { afterEach, describe, expect, it } from 'vitest'
import SocketManager from '../../api/lib/SocketManager.ts'

const BYTES_PER_SECOND = 20_000

/** TCP proxy capping server->client throughput, like a slow ingress path */
function throttledProxy(targetPort: number): Promise<NetServer> {
	const proxy = createNetServer((client: Socket) => {
		const upstream = netConnect(targetPort, '127.0.0.1')
		client.pipe(upstream)

		const queue: Buffer[] = []
		let busy = false
		let upstreamClosed = false
		const pump = () => {
			if (busy) return
			const buf = queue.shift()
			if (!buf) {
				if (upstreamClosed) client.end()
				else upstream.resume()
				return
			}
			busy = true
			const chunk = buf.subarray(0, BYTES_PER_SECOND / 10)
			if (chunk.length < buf.length) {
				queue.unshift(buf.subarray(chunk.length))
			}
			client.write(chunk)
			setTimeout(() => {
				busy = false
				pump()
			}, 100)
		}
		upstream.on('data', (buf: Buffer) => {
			queue.push(buf)
			upstream.pause()
			pump()
		})
		upstream.on('close', () => {
			upstreamClosed = true
			if (!busy && !queue.length) client.end()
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
		// Random bytes keep the polling gzip from shrinking the payload
		const payload = randomBytes(180_000).toString('base64')

		const server = createServer()
		await new Promise<void>((resolve) =>
			server.listen(0, '127.0.0.1', resolve),
		)
		cleanups.push(
			() => new Promise<void>((resolve) => server.close(() => resolve())),
		)

		const socketManager = new SocketManager()
		socketManager.bindServer(server)
		cleanups.push(
			() =>
				new Promise<void>((resolve) =>
					socketManager.io.close(() => resolve()),
				),
		)
		socketManager.io.on('connection', (socket) => {
			socket.on('init', (_data, cb: (state: string) => void) =>
				cb(payload),
			)
		})

		const proxy = await throttledProxy(serverPort(server))
		cleanups.push(
			() => new Promise<void>((resolve) => proxy.close(() => resolve())),
		)

		const client: ClientSocket = ioClient(
			`http://127.0.0.1:${serverPort(proxy)}`,
			{ reconnection: false },
		)
		cleanups.push(() => {
			client.close()
		})

		const disconnects: string[] = []
		client.on('disconnect', (reason) => disconnects.push(reason))

		const upgraded = new Promise<number>((resolve) => {
			client.io.on('open', () => {
				const start = Date.now()
				client.io.engine.on('upgrade', () =>
					resolve(Date.now() - start),
				)
			})
		})

		const initElapsed = await new Promise<number>((resolve) => {
			client.on('connect', () => {
				const start = Date.now()
				client.emit('init', true, (state: string) => {
					expect(state.length).toBe(payload.length)
					resolve(Date.now() - start)
				})
			})
		})

		// The default 10 s upgradeTimeout would have dropped the probe by now
		expect(initElapsed).toBeGreaterThan(10_000)
		expect(await upgraded).toBeGreaterThan(10_000)
		expect(client.io.engine.transport.name).toBe('websocket')
		expect(disconnects).toEqual([])
	}, 30_000)
})
