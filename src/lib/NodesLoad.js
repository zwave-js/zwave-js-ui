/**
 * Bookkeeping for one load of the node list.
 *
 * Socket events are faster than the streamed list: an event for a node can
 * arrive before that node's line, and the line then carries an older snapshot.
 * Events for nodes not streamed yet are kept and replayed after the snapshot.
 */
export default class NodesLoad {
	constructor() {
		/** ids whose line was applied in this load */
		this.streamed = new Set()
		/** ids received as a full node over the socket during this load */
		this.receivedFull = new Set()
		/** id -> [{ action, args }] waiting for the node's line */
		this.pending = new Map()
	}

	/** Whether events for `nodeId` must be kept for replay */
	isWaiting(nodeId) {
		return !this.streamed.has(nodeId)
	}

	keep(nodeId, action, args) {
		let list = this.pending.get(nodeId)
		if (!list) {
			list = []
			this.pending.set(nodeId, list)
		}
		list.push({ action, args })
	}

	/** A full node came over the socket: it exists even if never streamed */
	markReceivedFull(nodeId) {
		this.receivedFull.add(nodeId)
	}

	/** Marks the node as streamed and returns the events to replay on it */
	takeReplays(nodeId) {
		this.streamed.add(nodeId)
		const list = this.pending.get(nodeId) ?? []
		this.pending.delete(nodeId)
		return list
	}

	/** Ids present before the load that the server no longer has */
	staleIds(currentIds) {
		return currentIds.filter(
			(id) => !this.streamed.has(id) && !this.receivedFull.has(id),
		)
	}
}
