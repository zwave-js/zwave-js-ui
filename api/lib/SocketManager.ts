'use strict'

import type { Server as HttpServer } from 'node:http'
import { module } from './logger.ts'
import type { Socket } from 'socket.io'
import { Server as SocketServer } from 'socket.io'
import { TypedEventEmitter } from './EventEmitter.ts'
import { inboundEvents } from './SocketEvents.ts'

const logger = module('Socket')

export interface SocketManagerEventCallbacks {
	[inboundEvents.init]: (socket: Socket) => void
	[inboundEvents.zwave]: (socket: Socket, data: any) => void
	[inboundEvents.hass]: (socket: Socket, data: any) => void
	[inboundEvents.mqtt]: (socket: Socket, data: any) => void
	[inboundEvents.zniffer]: (socket: Socket, data: any) => void
	clients: (
		event: 'connection' | 'disconnect',
		sockets: Map<string, Socket>,
	) => void
}

export type SocketManagerEvents = Extract<
	keyof SocketManagerEventCallbacks,
	inboundEvents
>

/**
 * The constructor
 */
class SocketManager extends TypedEventEmitter<SocketManagerEventCallbacks> {
	public io: SocketServer

	private activeSockets: Map<string, Socket> = new Map()

	authMiddleware: (socket: Socket, next: () => void) => void | undefined

	/**
	 * Binds socket.io to `server`
	 *
	 */
	bindServer(server: HttpServer) {
		this.io = new SocketServer(server, {
			path: '/socket.io',
		})

		this.io.on('error', (err) => {
			logger.error(`Socket error: ${err.message}`)
		})

		this.io
			.use(this._authMiddleware())
			.on('connection', this._onConnection.bind(this))
	}

	/**
	 * Attaches the already-bound socket.io instance to an additional http
	 * server: connections from it flow into the same io, namespaces and
	 * middleware
	 */
	attachServer(server: HttpServer) {
		if (!this.io) {
			throw new Error('bindServer must be called before attachServer')
		}
		this.io.attach(server)
	}

	private _authMiddleware(): (socket: Socket, next: () => void) => void {
		return (socket: Socket, next: () => void) => {
			if (this.authMiddleware !== undefined) {
				this.authMiddleware(socket, next)
			} else {
				next()
			}
		}
	}

	/**
	 * Handles new socket connections
	 *
	 */
	private _onConnection(socket: Socket) {
		logger.debug(`New connection ${socket.id}`)

		// add socket to active sockets
		this.activeSockets.set(socket.id, socket)
		this.emit('clients', 'connection', this.activeSockets)

		// register inbound events from this socket
		// subscribe/unsubscribe are handled directly in app.ts, skip them here
		for (const k in inboundEvents) {
			const eventName = inboundEvents[k]
			if (
				eventName === inboundEvents.subscribe ||
				eventName === inboundEvents.unsubscribe
			) {
				continue
			}
			socket.on(
				eventName,
				this._emitEvent.bind(
					this,
					eventName as SocketManagerEvents,
					socket,
				),
			)
		}

		// https://socket.io/docs/v4/server-socket-instance/#events
		socket.on('disconnect', (reason) => {
			logger.debug(`User disconnected from ${socket.id}: ${reason}`)
			this.activeSockets.delete(socket.id)
			this.emit('clients', 'disconnect', this.activeSockets)
		})
	}

	/**
	 * Logs and emits the `eventName` with `socket` and `args` as parameters
	 *
	 */
	private _emitEvent(
		eventName: SocketManagerEvents,
		socket: Socket,
		data: any,
	) {
		logger.debug(`Event ${eventName} emitted to ${socket.id}`)
		this.emit(eventName, socket, data)
	}
}

/**
 * Whether a socket is in `room` and not in `except`. Check this before
 * emitting to a room, because socket.io serializes the packet even when no
 * socket receives it.
 */
export function hasSocketsInRoom(
	io: SocketServer,
	room: string,
	except?: string,
): boolean {
	const rooms = io.sockets.adapter.rooms
	const members = rooms.get(room)
	if (!members) return false

	const excluded = except ? rooms.get(except) : undefined
	if (!excluded) return members.size > 0

	for (const id of members) {
		if (!excluded.has(id)) return true
	}
	return false
}

export default SocketManager
