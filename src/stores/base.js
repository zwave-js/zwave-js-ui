import { defineStore } from 'pinia'
import {
	colorSchemeToDarkMode,
	loadColorScheme,
	prefersColorSchemeDark,
} from '../lib/colorScheme'
import { deepEqual } from '../lib/utils'
import { manager, instances } from '../lib/instanceManager'
import logger from '../lib/logger'

import { Settings } from '../modules/Settings'
import NodesLoad from '../lib/NodesLoad'
import { fetchNodesList } from '../lib/nodesStream'
import { NODE_DETAIL_KEYS } from '@server/lib/shared'

const settings = new Settings(localStorage)

const log = logger.get('Store:Base')

/** How often streamed nodes are pushed to the store, in ms */
const NODES_FLUSH_MS = 200

/** The running node list load: { session: NodesLoad, controller } */
let currentLoad = null

/** Copies object args, as some actions change the objects they receive */
const copyArgs = (args) =>
	args.map((a) => (a && typeof a === 'object' ? { ...a } : a))

/** How long stale node detail waits before it is reloaded, in ms */
const DETAIL_REFRESH_MS = 300

/**
 * Asks the server for node detail: (ids, apply) => Promise, where `apply`
 * gets the details as soon as they arrive (see `setNodeDetailRequester`)
 */
let requestNodesDetail = null
/** Running detail request per node id: { promise } */
const detailRequests = new Map()
/** How many mounted views show each node's detail */
const detailUsers = new Map()
/** Nodes whose detail went stale, reloaded together after a short wait */
const staleDetail = new Set()
let staleDetailTimer

/** The server keys values by id, the UI keeps them in a list */
export function toValueList(values) {
	const list = []
	for (const k in values) {
		values[k].newValue = values[k].value
		list.push(values[k])
	}
	return list
}

const useBaseStore = defineStore('base', {
	state: () => ({
		inited: false,
		auth: undefined,
		controllerId: undefined,
		serial_ports: [],
		managedExternally: [],
		scales: [],
		nodes: [],
		nodesMap: new Map(),
		nodesLoad: { state: 'idle', received: 0, total: 0 },
		/**
		 * Detail (values, groups, ...) of each node, loaded on demand:
		 * 'loading', 'loaded', 'refreshing' (loaded, a newer copy is on its
		 * way) or 'error'. Nodes missing here have no detail.
		 */
		nodeDetail: new Map(),
		user: {},
		tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
		locale: undefined, // uses default browser locale
		debugCaptureActive: false, // Track if debug capture is active
		preferences: settings.load('preferences', {
			eventsList: {},
			smartStartTable: {},
		}),
		zwave: {
			enabled: true,
			port: '/dev/zwave',
			allowBootloaderOnly: false,
			commandsTimeout: 30,
			logLevel: 'debug',
			rf: {
				region: undefined,
				maxLongRangePowerlevel: 'auto',
				autoPowerlevels: true,
				txPower: {
					powerlevel: 'auto',
					measured0dBm: undefined,
				},
			},
			securityKeys: {
				S2_Unauthenticated: '',
				S2_Authenticated: '',
				S2_AccessControl: '',
				S0_Legacy: '',
			},
			securityKeysLongRange: {
				S2_Authenticated: '',
				S2_AccessControl: '',
			},
			deviceConfigPriorityDir: '',
			logEnabled: true,
			logToFile: true,
			maxFiles: 7,
			serverEnabled: false,
			serverServiceDiscoveryDisabled: false,
			enableSoftReset: true,
			disableOptimisticValueUpdate: false,
			enableStatistics: undefined, // keep it undefined so the user dialog will show up
			serverPort: 3000,
			serverHost: undefined,
			maxNodeEventsQueueSize: 100,
			higherReportsTimeout: false,
			disableControllerRecovery: false,
			disableWatchdog: false,
			disableAutomaticFirmwareUpdateChecks: false,
		},
		backup: {
			storeBackup: false,
			storeCron: '0 0 * * *',
			storeKeep: 7,
			storeFloorPlans: true,
			nvmBackup: false,
			nvmBackupOnEvent: false,
			nvmCron: '0 0 * * *',
			nvmKeep: 7,
		},
		mqtt: {
			name: 'zwave-js-ui',
			host: 'localhost',
			port: 1883,
			qos: 1,
			prefix: 'zwave',
			reconnectPeriod: 3000,
			retain: true,
			clean: true,
			auth: false,
			username: undefined,
			password: undefined,
		},
		zniffer: {
			enabled: false,
			port: '',
			logEnabled: true,
			logToFile: true,
			maxFiles: 7,
			securityKeys: {
				S2_Unauthenticated: '',
				S2_Authenticated: '',
				S2_AccessControl: '',
				S0_Legacy: '',
			},
			securityKeysLongRange: {
				S2_Authenticated: '',
				S2_AccessControl: '',
			},
			convertRSSI: false,
			defaultFrequency: undefined,
		},
		devices: [],
		gateway: {
			type: 0,
			plugins: [],
			authEnabled: false,
			payloadType: 0,
			nodeNames: true,
			hassDiscovery: false,
			discoveryPrefix: 'homeassistant',
			useLocationAsSuggestedArea: false,
			ccConfigEnabledByDefault: false,
			logEnabled: false,
			logLevel: 'debug',
			logToFile: false,
			values: [],
			jobs: [],
			disableChangelog: false,
			notifyNewVersions: false,
		},
		appInfo: {
			homeid: '',
			homeHex: '',
			appVersion: '',
			zwaveVersion: '',
			serverVersion: '',
			controllerStatus: 'Unknown',
			newConfigVersion: undefined,
		},
		znifferState: {
			error: '',
			started: false,
			supportedFrequencies: {},
			frequency: false,
			lrRegions: [],
			supportedLRChannelConfigs: {},
			lrChannelConfig: false,
		},
		ui: {
			colorScheme: loadColorScheme(settings),
			navTabs: settings.load('navTabs', false),
			showTabLabels: settings.load('showTabLabels', false),
			compactMode: settings.load('compact', false),
			streamerMode: settings.load('streamerMode', false),
			browserTitle: settings.load('browserTitle', 'Z-Wave JS UI'),
		},
		uiState: {
			darkMode: colorSchemeToDarkMode(loadColorScheme(settings)),
			// Active nodes view ('physical' | 'virtual'), shared between the
			// regular table and the compact (smart) view so the selection
			// stays consistent when switching between them.
			nodeView: 'physical',
		},
	}),
	getters: {
		/** True while the first nodes of a load have not arrived yet */
		waitingForNodes() {
			return this.nodesLoad.state === 'loading' && this.nodes.length === 0
		},
		controllerNode() {
			return this.controllerId ? this.getNode(this.controllerId) : null
		},
		settings() {
			return settings
		},
		isSettingManagedExternally() {
			return (settingPath) => {
				return this.managedExternally.includes(settingPath)
			}
		},
	},
	actions: {
		getDateTimeString(date) {
			if (typeof date === 'string' || typeof date === 'number') {
				date = new Date(date)
			}

			return date.toLocaleString(this.locale, {
				timeZone: this.tz,
			})
		},
		getNode(id) {
			if (typeof id === 'string') {
				id = parseInt(id)
			}

			return this.nodes[this.nodesMap.get(id)]
		},
		getValue(v) {
			const node = this.getNode(v.nodeId)

			if (node && node.values) {
				return node.values.find((i) => i.id === v.id)
			} else {
				return null
			}
		},

		updateMeshGraph(node) {
			// empty mutation, will be caught in Mesh.vue $onAction
		},
		onUserLogged(user) {
			Object.assign(this.user, user)
		},
		setControllerStatus(data) {
			this.appInfo.controllerStatus = data
		},
		setAppInfo(data) {
			this.appInfo.homeid = data.homeid
			this.appInfo.homeHex = data.name
			this.appInfo.appVersion = data.appVersion
			this.appInfo.zwaveVersion = data.zwaveVersion
			this.appInfo.serverVersion = data.serverVersion
			this.appInfo.newConfigVersion = data.newConfigVersion
		},
		setZnifferState(data) {
			this.znifferState = {
				...this.znifferState,
				...data,
			}
		},
		setValue(valueId) {
			if (!this.isDetailLive(valueId.nodeId)) return
			const toReplace = this.getValue(valueId)
			const node = this.getNode(valueId.nodeId)

			if (node && toReplace) {
				const index = node.values.indexOf(toReplace)
				if (index >= 0) {
					if (valueId.newValue === undefined) {
						valueId.newValue = valueId.value
					}
					node.values.splice(index, 1, valueId)
				}
			}
		},
		updateValue(data) {
			if (!this.isDetailLive(data.nodeId)) return
			const valueId = this.getValue(data)

			if (valueId) {
				valueId.newValue = data.value
				valueId.value = data.value
			} else {
				// means that this value has been added
				const node = this.getNode(data.nodeId)
				if (node) {
					data.newValue = data.value
					node.values.push(data)
				}
			}
		},
		removeValue(data) {
			if (!this.isDetailLive(data.nodeId)) return
			const valueId = this.getValue(data)
			if (valueId) {
				const node = this.getNode(data.nodeId)
				const index = node.values.indexOf(valueId)

				if (index >= 0) {
					node.values.splice(index, 1)
				}
			}
		},
		updateNode(n, isPartial = false) {
			let index = this.nodesMap.get(n.id)

			// we received a partial node but we don't have
			// the full node yet, so ignore it
			if (isPartial && index === undefined) {
				log.warn(
					'Received partial node info about an unknown node, skipping...',
					n,
				)
				return
			}

			// when a node in included this is called multiple times:
			// - on node found event, isPartial = false
			// - on node added, isPartial = false
			// - on different interview stages updates, isPartial = true
			// - on node ready, isPartial = false

			if (n.detailStale) {
				delete n.detailStale
				this.onNodeDetailStale(n.id)
			}

			// detail changes only count once the detail is loaded
			if (isPartial && !this.isDetailLive(n.id)) {
				for (const key of NODE_DETAIL_KEYS) {
					delete n[key]
				}
			}

			if (n.values) {
				n.values = toValueList(n.values)
			}

			if (index >= 0) {
				n = Object.assign(this.nodes[index], n)
			}

			n._name = n.name
				? n.name + (n.loc ? ' (' + n.loc + ')' : '')
				: 'NodeID_' + n.id

			// make them observable
			if (!n.statistics) {
				n.statistics = false
			}

			// make it observable
			if (!n.applicationRoute) {
				n.applicationRoute = false
			}

			if (!n.prioritySUCReturnRoute) {
				n.prioritySUCReturnRoute = false
			}

			if (n.isControllerNode) {
				this.controllerId = n.id
			}

			// when the node already exists, Object.assign above mutated this.nodes[index]
			// in place; Vue 3 reactivity propagates the per-field changes without us
			// needing to splice the slot. Splicing would invalidate v-data-table's row
			// tracking and drop the expanded-row state mid-edit (see #4639).
			if (index === undefined) {
				this.nodes.push(n)
				this.nodesMap.set(n.id, this.nodes.length - 1)
			}
		},
		resetNodes() {
			// using this.nodes = [] doesn't work for reactivity
			this.nodes.splice(0, this.nodes.length)
			this.nodesMap = new Map()
			// the detail went with the nodes
			this.nodeDetail.clear()
			detailRequests.clear()
		},
		/** Applies streamed nodes, then the events kept for each of them */
		upsertNodes(nodes, session) {
			for (const node of nodes) {
				// the streamed node replaces the old copy: JSON leaves out
				// the fields the server cleared meanwhile. Loaded detail stays
				// until its reload, see loadNodes
				const old = this.getNode(node.id)
				if (old) {
					for (const key of Object.keys(old)) {
						if (!(key in node) && !NODE_DETAIL_KEYS.includes(key)) {
							delete old[key]
						}
					}
				}
				this.updateNode(node)
				this.replayNodeEvents(session.takeReplays(node.id))
			}
		},
		replayNodeEvents(entries) {
			for (const { action, args } of entries) {
				const [data] = args
				const node = this.getNode(data.nodeId ?? data.id)
				// these two append, and the snapshot may already hold the entry
				if (
					action === 'addNodeEvent' &&
					node?.eventsQueue?.some(
						(e) =>
							e.time === data.event.time &&
							e.event === data.event.event,
					)
				) {
					continue
				}
				if (
					action === 'setStatistics' &&
					data.bgRssi &&
					node?.bgRSSIPoints?.some(
						(p) => p.timestamp === data.bgRssi.timestamp,
					)
				) {
					delete data.bgRssi
				}
				this[action](...args)
			}
		},
		/**
		 * Entry point for socket events that change a node. While the node
		 * list loads, events for nodes not streamed yet are also kept and
		 * replayed after the node's line (see NodesLoad).
		 */
		applyNodeEvent(nodeId, action, ...args) {
			const session = currentLoad?.session
			if (session?.isWaiting(nodeId)) {
				session.keep(nodeId, action, copyArgs(args))
				const [, isPartial] = args
				const isFullNode = action === 'updateNode' && !isPartial
				if (isFullNode) {
					session.markReceivedFull(nodeId)
				} else if (this.nodesMap.get(nodeId) === undefined) {
					// nothing to update yet, the replay will do it
					return
				}
			}
			this[action](...args)
		},
		cancelNodesLoad() {
			currentLoad?.controller.abort()
			currentLoad = null
			this.nodesLoad.state = 'idle'
		},
		/**
		 * Loads the node list from the server, streamed. Nodes already in
		 * the store are updated in place; the ones the server no longer has
		 * are removed at the end. Starting a new load cancels the running one.
		 * Throws on failure; an error with `code === 3` means auth failed.
		 */
		async loadNodes({ onMeta }) {
			currentLoad?.controller.abort()
			const load = {
				session: new NodesLoad(),
				controller: new AbortController(),
			}
			currentLoad = load
			// detail loaded before this load may have missed events
			const knownDetail = [...this.nodeDetail.keys()]
			Object.assign(this.nodesLoad, {
				state: 'loading',
				received: 0,
				total: 0,
			})

			let batch = []
			let timer
			const flush = () => {
				clearTimeout(timer)
				timer = undefined
				if (currentLoad !== load) return
				const nodes = batch
				batch = []
				this.upsertNodes(nodes, load.session)
				this.nodesLoad.received += nodes.length
			}

			try {
				await fetchNodesList({
					signal: load.controller.signal,
					onLine: (line) => {
						if (line.type === 'meta') {
							this.nodesLoad.total = line.total
							onMeta(line)
						} else if (line.type === 'node') {
							batch.push(line.node)
							// re-render a few times per second, not per node
							if (!timer)
								timer = setTimeout(flush, NODES_FLUSH_MS)
						}
					},
				})

				flush()
				const stale = load.session.staleIds(this.nodes.map((n) => n.id))
				for (const id of stale) {
					this.removeNode({ id })
				}
				this.reloadNodesDetail(knownDetail)
				this.nodesLoad.state = 'done'
			} catch (error) {
				clearTimeout(timer)
				// a newer load took over, or the load was cancelled
				if (currentLoad !== load) return
				// keep what arrived before the error
				flush()
				this.nodesLoad.state = 'error'
				throw error
			} finally {
				if (currentLoad === load) currentLoad = null
			}
		},
		removeNode(n) {
			const index = this.nodesMap.get(n.id)
			this.nodeDetail.delete(n.id)
			detailRequests.delete(n.id)

			if (index >= 0) {
				this.nodes.splice(index, 1)
				// splice shifts every node after `index` down by one, so the cached
				// id -> index map is now stale for all of them. Rebuild it so getNode
				// and updateNode keep resolving to the right slot — otherwise partial
				// updates (e.g. status changes after Replace Failed Node) land on the
				// wrong node and the UI goes stale until a refresh (see #4666).
				this.nodesMap = new Map(
					this.nodes.map((node, i) => [node.id, i]),
				)
			}
		},
		/** True when the node detail is loaded and follows live events */
		isDetailLive(nodeId) {
			return this.nodeDetail.get(nodeId) === 'loaded'
		},
		/**
		 * Sets how node detail is requested. The requester must call `apply`
		 * with the reply before the socket delivers the next event, so no
		 * event for the node is lost in between.
		 */
		setNodeDetailRequester(requester) {
			requestNodesDetail = requester
		},
		/**
		 * Loads the detail of the given nodes, unless loaded already, and
		 * waits for it. Requests already running are shared. Never rejects:
		 * `nodeDetail` tells how each node ended up.
		 */
		async ensureNodesDetail(ids) {
			const missing = ids.filter(
				(id) => !detailRequests.has(id) && !this.isDetailLive(id),
			)
			if (missing.length > 0) {
				this.fetchNodesDetail(missing)
			}
			// a newer request can replace the one awaited
			let pending
			while (
				(pending = ids
					.map((id) => detailRequests.get(id)?.promise)
					.filter(Boolean)).length > 0
			) {
				await Promise.all(pending)
			}
		},
		/**
		 * Requests the detail of the given nodes, replacing any running
		 * request for them. Socket events for a node are dropped until its
		 * detail arrives: the socket delivers the reply after the events
		 * the server sent before it, and those are part of the reply.
		 */
		fetchNodesDetail(ids) {
			const request = {}
			for (const id of ids) {
				detailRequests.set(id, request)
				const state = this.nodeDetail.get(id)
				this.nodeDetail.set(
					id,
					state === 'loaded' || state === 'refreshing'
						? 'refreshing'
						: 'loading',
				)
			}
			const isCurrent = (id) => detailRequests.get(id) === request

			request.promise = (async () => {
				try {
					if (!requestNodesDetail) {
						throw new Error('Not connected')
					}
					await requestNodesDetail(ids, (details) => {
						const applied = new Set()
						for (const detail of details) {
							if (
								isCurrent(detail.id) &&
								this.applyNodeDetail(detail)
							) {
								applied.add(detail.id)
							}
						}
						const unknown = []
						for (const id of ids) {
							if (!isCurrent(id)) continue
							this.nodeDetail.set(
								id,
								applied.has(id) ? 'loaded' : 'error',
							)
							if (!applied.has(id)) unknown.push(id)
						}
						if (unknown.length > 0) {
							log.warn(
								`No detail for nodes ${unknown.join(', ')}: unknown to the server or to the UI`,
							)
						}
					})
				} catch (error) {
					log.error(
						`Error while loading the detail of nodes ${ids.join(', ')}`,
						error,
					)
					for (const id of ids) {
						if (isCurrent(id)) this.nodeDetail.set(id, 'error')
					}
				} finally {
					for (const id of ids) {
						if (isCurrent(id)) detailRequests.delete(id)
					}
				}
			})()
		},
		/** Puts the detail into its node, returns false if the node is unknown */
		applyNodeDetail(detail) {
			const node = this.getNode(detail.id)
			if (!node) return false
			for (const key of NODE_DETAIL_KEYS) {
				if (!(key in detail)) delete node[key]
			}
			if (detail.values) {
				detail.values = toValueList(detail.values)
			}
			Object.assign(node, detail)
			return true
		},
		/** For nodes that exist only in the UI: no detail to load */
		markNodeDetailLoaded(id) {
			this.nodeDetail.set(id, 'loaded')
		},
		/** Drops a node's detail: it loads again when a view needs it */
		forgetNodeDetail(id) {
			const node = this.getNode(id)
			if (node) {
				for (const key of NODE_DETAIL_KEYS) {
					delete node[key]
				}
			}
			this.nodeDetail.delete(id)
			detailRequests.delete(id)
		},
		/**
		 * Reloads the detail a view shows or waits for, and drops the rest.
		 * Used when the detail may be outdated.
		 */
		reloadNodesDetail(ids) {
			const reload = []
			for (const id of ids) {
				if (!this.nodeDetail.has(id)) continue
				if (detailUsers.get(id) > 0 || detailRequests.has(id)) {
					reload.push(id)
				} else {
					this.forgetNodeDetail(id)
				}
			}
			if (reload.length > 0) {
				this.fetchNodesDetail(reload)
			}
		},
		/**
		 * Reloads the node detail a moment later, with the others that go
		 * stale meanwhile: an interview sends a burst of whole-node updates.
		 */
		onNodeDetailStale(id) {
			if (!this.nodeDetail.has(id)) return
			staleDetail.add(id)
			if (!staleDetailTimer) {
				staleDetailTimer = setTimeout(() => {
					staleDetailTimer = undefined
					const ids = [...staleDetail]
					staleDetail.clear()
					this.reloadNodesDetail(ids)
				}, DETAIL_REFRESH_MS)
			}
		},
		/** A view starts showing the node detail: loads it if needed */
		retainNodeDetail(id) {
			detailUsers.set(id, (detailUsers.get(id) ?? 0) + 1)
			void this.ensureNodesDetail([id])
		},
		releaseNodeDetail(id) {
			const users = (detailUsers.get(id) ?? 0) - 1
			if (users > 0) detailUsers.set(id, users)
			else detailUsers.delete(id)
		},
		setNeighbors(neighbors) {
			for (const nodeId in neighbors) {
				const node = this.getNode(nodeId)
				if (node) {
					node.neighbors = neighbors[nodeId]
				}
			}
		},
		addNodeEvent(data) {
			const node = this.getNode(data.nodeId)
			if (node && this.isDetailLive(data.nodeId)) {
				node.eventsQueue.push(data.event)
				while (
					node.eventsQueue.length > this.zwave.maxNodeEventsQueueSize
				) {
					node.eventsQueue.shift()
				}
			}
		},
		setStatistics(data) {
			const node = this.getNode(data.nodeId)
			delete data.nodeId

			let emitMeshUpdate = false

			if (node) {
				let lastReceive = node.lastReceive
				let lastTransmit = node.lastTransmit
				let errorReceive = false
				let errorTransmit = false

				if (!node.statistics && data.statistics) {
					// first statistics for this node, mesh graph needs update
					emitMeshUpdate = true
				}

				if (node.statistics && data.statistics) {
					if (node.isControllerNode) {
						const prev = node.statistics
						const cur = data.statistics

						// Check for changes on the TX side
						if (
							prev.NAK < cur.NAK ||
							prev.messagesDroppedTX < cur.messagesDroppedTX ||
							prev.timeoutACK < cur.timeoutACK ||
							prev.timeoutResponse < cur.timeoutResponse ||
							prev.timeoutCallback < cur.timeoutCallback
						) {
							//There was an error transmitting
							errorTransmit = true
							lastTransmit = data.lastActive
						} else if (prev.messagesTX < cur.messagesTX) {
							// A message was sent
							errorTransmit = false
							lastTransmit = data.lastActive
						}

						// Check for changes on the RX side
						if (prev.messagesDroppedRX < cur.messagesDroppedRX) {
							//There was an error receiving
							errorReceive = true
							lastReceive = data.lastActive
						} else if (prev.messagesRX < cur.messagesRX) {
							// A message was received
							errorReceive = false
							lastReceive = data.lastActive
						}
					} else {
						const prev = node.statistics
						const cur = data.statistics

						// Check for changes on the TX side
						if (
							prev.commandsDroppedTX < cur.commandsDroppedTX ||
							prev.timeoutResponse < cur.timeoutResponse
						) {
							//There was an error transmitting
							errorTransmit = true
							lastTransmit = data.lastActive
						} else if (prev.commandsTX < cur.commandsTX) {
							// A message was sent
							errorTransmit = false
							lastTransmit = data.lastActive
						}

						// Check for changes on the RX side
						if (prev.commandsDroppedRX < cur.commandsDroppedRX) {
							//There was an error receiving
							errorReceive = true
							lastReceive = data.lastActive
						} else if (prev.commandsRX < cur.commandsRX) {
							// A message was received
							errorReceive = false
							lastReceive = data.lastActive
						}

						if (
							!deepEqual(prev.lwr, cur.lwr) ||
							!deepEqual(prev.nlwr, cur.nlwr) ||
							cur.rssi != prev.rssi
						) {
							// mesh graph changed
							emitMeshUpdate = true
						}
					}
				}

				if (
					node.isControllerNode &&
					data.bgRssi &&
					this.isDetailLive(node.id)
				) {
					if (!node.bgRSSIPoints) {
						node.bgRSSIPoints = []
					}
					node.bgRSSIPoints.push(data.bgRssi)

					if (node.bgRSSIPoints.length > 360) {
						const firstPoint = node.bgRSSIPoints[0]
						const lastPoint =
							node.bgRSSIPoints[node.bgRSSIPoints.length - 1]

						const maxTimeSpan = 3 * 60 * 60 * 1000 // 3 hours

						if (
							lastPoint.timestamp - firstPoint.timestamp >
							maxTimeSpan
						) {
							node.bgRSSIPoints.shift()
						}
					}
				}

				const routeUpdated = (prop) => {
					return (
						data[prop] === false ||
						(data[prop] !== undefined &&
							!deepEqual(data[prop], node[prop]))
					)
				}

				if (
					!emitMeshUpdate &&
					(routeUpdated('applicationRoute') ||
						routeUpdated('prioritySUCReturnRoute') ||
						routeUpdated('customSUCReturnRoutes'))
				) {
					// mesh graph changed
					emitMeshUpdate = true
				}

				if (emitMeshUpdate) {
					this.updateMeshGraph(node)
				}

				Object.assign(node, {
					...data,
					lastReceive,
					lastTransmit,
					errorReceive,
					errorTransmit,
				})
			}
		},
		setRebuildRoutesProgress(nodesProgress) {
			for (const [nodeId, progress] of nodesProgress) {
				const node = this.getNode(nodeId)
				if (node) {
					node.rebuildRoutesProgress = progress
				}
			}
		},
		initSettings(conf) {
			if (conf) {
				Object.assign(this.zwave, conf.zwave || {})
				if (!this.zwave.rf) {
					this.zwave.rf = {}
				}

				if (!this.zwave.rf.txPower) {
					this.zwave.rf.txPower = {}
				}

				Object.assign(this.mqtt, conf.mqtt || {})
				Object.assign(this.zniffer, conf.zniffer || {})
				Object.assign(this.gateway, conf.gateway || {})
				Object.assign(this.backup, conf.backup || {})
				Object.assign(this.ui, conf.ui || {})

				// Update browser title if set in settings
				if (this.ui.browserTitle) {
					document.title = this.ui.browserTitle
				}
			}

			// check if auth is changed in settings
			const app = manager.getInstance(instances.APP)
			if (app) {
				app.checkAuth()
			}
		},
		/**
		 * Initialize the color scheme by:
		 * - Setting up an event listener for preferred color scheme changes.
		 *     This will set the dark mode only if `ui.colorScheme` is `'system'`.
		 * - Setting the color scheme and dark mode to the value in settings.
		 */
		initColorScheme() {
			prefersColorSchemeDark.addEventListener('change', (event) => {
				// Bail if the color scheme is not set by the system.
				if (this.ui.colorScheme !== 'system') {
					return
				}

				this.setDarkMode(event.matches)
			})

			// ensure local storage is in sync with the store
			// to prevent theme switch on startup
			this.setColorScheme(this.ui.colorScheme)
		},
		initPorts(ports) {
			if (ports) {
				this.serial_ports = ports || []
			}
		},
		initScales(scales) {
			if (scales) {
				this.scales = scales || []
			}
		},
		initDevices(devices) {
			if (!this.gateway.values) this.gateway.values = []

			if (devices) {
				// replace, don't append: init runs on every config load
				const list = []

				// devices is an object where key is the device ID and value contains
				// device information
				for (const k in devices) {
					const d = devices[k]
					d.value = k

					const values = []

					// device.values is an object where key is the valueID (cmdClass-instance-index) and value contains
					// value information
					for (const id in d.values) {
						const val = d.values[id]
						values.push(val)
					}

					d.values = values

					list.push(d)
				}

				this.devices = list
			}
		},
		init(data) {
			if (data) {
				if (data.tz) {
					// validate timezone
					try {
						new Intl.DateTimeFormat(undefined, {
							timeZone: data.tz,
						})
						this.tz = data.tz
					} catch (e) {
						log.error('Invalid timezone:', data.tz)
						const app = manager.getInstance(instances.APP)
						if (app) {
							app.showSnackbar(
								`Invalid timezone: ${data.tz}`,
								'error',
							)
						}
					}
				}

				if (data.locale) {
					this.locale = data.locale
				}

				this.initSettings(data.settings)
				this.initColorScheme()
				// serial_ports loaded separately now
				if (data.serial_ports) {
					this.initPorts(data.serial_ports)
				}
				this.initScales(data.scales)
				this.initDevices(data.devices)
				this.managedExternally = data.managedExternally || []

				this.inited = true
			}
		},
		/**
		 * Sets the {@link ColorScheme} and updates the {@link DarkMode} accordingly.
		 * @param {ColorScheme} value
		 */
		setColorScheme(value) {
			settings.store('colorScheme', value)
			this.ui.colorScheme = value
			this.setDarkMode(colorSchemeToDarkMode(value))
		},
		setDarkMode(value) {
			// the `darkMode` watcher in App.vue will change vuetify theme
			this.uiState.darkMode = value

			const metaThemeColor = document.querySelector(
				'meta[name=theme-color]',
			)
			const metaThemeColor2 = document.querySelector(
				'meta[name=msapplication-TileColor]',
			)

			if (metaThemeColor) {
				metaThemeColor.setAttribute('content', value ? '#000' : '#fff')
			}
			if (metaThemeColor2) {
				metaThemeColor2.setAttribute('content', value ? '#000' : '#fff')
			}
		},
		setNavTabs(value) {
			settings.store('navTabs', value)
			this.ui.navTabs = value
		},
		setShowTabLabels(value) {
			settings.store('showTabLabels', value)
			this.ui.showTabLabels = value
		},
		setStreamerMode(value) {
			settings.store('streamerMode', value)
			this.ui.streamerMode = value
		},
		setCompactMode(value) {
			settings.store('compact', value)
			this.ui.compactMode = value
		},
		setNodeView(value) {
			this.uiState.nodeView = value
		},
		setBrowserTitle(value) {
			const title = value || 'Z-Wave JS UI'
			settings.store('browserTitle', title)
			this.ui.browserTitle = title
			document.title = title
		},
		getPreference(key, defaultValue) {
			return {
				...defaultValue,
				...(this.preferences[key] || {}),
			}
		},
		savePreferences(pref) {
			settings.store(
				'preferences',
				pref ? Object.assign(this.preferences, pref) : this.preferences,
			)
		},
	},
})

export default useBaseStore
