export const socketEvents = {
	/** @deprecated only sent to clients that still request state with `INITED`; load nodes from `GET /api/nodes` */
	init: 'INIT',
	nodesReload: 'NODES_RELOAD', // node list changed as a whole (e.g. driver restart): load it again
	controller: 'CONTROLLER_CMD', // controller status updates
	connected: 'CONNECTED', // socket status
	nodeFound: 'NODE_FOUND',
	nodeAdded: 'NODE_ADDED',
	nodeRemoved: 'NODE_REMOVED',
	nodeUpdated: 'NODE_UPDATED',
	valueUpdated: 'VALUE_UPDATED',
	valueRemoved: 'VALUE_REMOVED',
	metadataUpdated: 'METADATA_UPDATED',
	rebuildRoutesProgress: 'REBUILD_ROUTES_PROGRESS',
	healthCheckProgress: 'HEALTH_CHECK_PROGRESS',
	info: 'INFO',
	api: 'API_RETURN', // api results
	debug: 'DEBUG',
	statistics: 'STATISTICS',
	nodeEvent: 'NODE_EVENT',
	grantSecurityClasses: 'GRANT_SECURITY_CLASSES',
	validateDSK: 'VALIDATE_DSK',
	inclusionAborted: 'INCLUSION_ABORTED',
	znifferFrame: 'ZNIFFER_FRAME',
	znifferState: 'ZNIFFER_STATE',
	linkReliability: 'LINK_RELIABILITY',
	otwFirmwareUpdate: 'OTW_FIRMWARE_UPDATE',
} as const
export type socketEvents = (typeof socketEvents)[keyof typeof socketEvents]

// events from client ---> server
export const inboundEvents = {
	/** @deprecated load nodes from `GET /api/nodes` instead */
	init: 'INITED',
	zwave: 'ZWAVE_API', // call a zwave api
	hass: 'HASS_API', // call an hass api
	mqtt: 'MQTT_API', // call an mqtt api
	zniffer: 'ZNIFFER_API', // call a zniffer api
	subscribe: 'SUBSCRIBE',
	unsubscribe: 'UNSUBSCRIBE',
} as const
export type inboundEvents = (typeof inboundEvents)[keyof typeof inboundEvents]

/**
 * Room of the sockets in the `nodes` channel that loaded state with the
 * deprecated `INITED`: node events carry whole nodes for them, summaries for
 * everyone else.
 */
export const LEGACY_NODES_ROOM = 'nodes:whole'

// connect_error message the auth middleware rejects with; the UI logs out on it
export const SOCKET_AUTH_ERROR = 'Authentication error'

/** Channel-to-events mapping for room-based Socket.IO filtering */
export const channelMap: Record<string, socketEvents[]> = {
	controller: [
		socketEvents.controller,
		socketEvents.connected,
		socketEvents.info,
	],
	nodes: [
		socketEvents.nodeFound,
		socketEvents.nodeAdded,
		socketEvents.nodeRemoved,
		socketEvents.nodeUpdated,
		socketEvents.nodesReload,
		socketEvents.nodeEvent,
		socketEvents.grantSecurityClasses,
		socketEvents.validateDSK,
		socketEvents.inclusionAborted,
	],
	values: [
		socketEvents.valueUpdated,
		socketEvents.valueRemoved,
		socketEvents.metadataUpdated,
	],
	statistics: [socketEvents.statistics],
	firmware: [socketEvents.otwFirmwareUpdate],
	debug: [socketEvents.debug],
	znifferFrames: [socketEvents.znifferFrame],
	znifferState: [socketEvents.znifferState],
	rebuild: [socketEvents.rebuildRoutesProgress],
	diagnostics: [
		socketEvents.healthCheckProgress,
		socketEvents.linkReliability,
	],
}

/** Reverse lookup: event name → channel */
export const eventToChannel: Record<string, string> = {}
for (const [channel, events] of Object.entries(channelMap)) {
	for (const evt of events) {
		eventToChannel[evt] = channel
	}
}

/** All available channel names */
export const ALL_CHANNELS = Object.keys(channelMap)
