import { RFRegion } from 'zwave-js'
import type { ZUINode } from './ZwaveClient.ts'

export function regionSupportsAutoPowerlevel(region: RFRegion): boolean {
	return (
		region === RFRegion.Europe ||
		region === RFRegion['Europe (Long Range)'] ||
		region === RFRegion.USA ||
		region === RFRegion['USA (Long Range)']
	)
}

/** Content type of the streamed node list (`GET /api/nodes`) */
export const NDJSON_CONTENT_TYPE = 'application/x-ndjson'

/**
 * Node fields the UI loads only when a view needs them. They hold most of a
 * node's data, `values` above all. A new `ZUINode` field is in the summary
 * unless it is added here.
 */
export const NODE_DETAIL_KEYS = [
	'values',
	'deviceConfig',
	'hassDevices',
	'eventsQueue',
	'bgRSSIPoints',
	'groups',
	'schedule',
	'userCodes',
	'accessControl',
] as const satisfies readonly (keyof ZUINode)[]

export type NodeDetailKey = (typeof NODE_DETAIL_KEYS)[number]
export type ZUINodeSummary = Omit<ZUINode, NodeDetailKey>
/** A whole-node `NODE_UPDATED`: the client reloads the detail it has */
export type ZUIStaleNodeSummary = ZUINodeSummary & { detailStale: true }
export type ZUINodeDetail = Pick<ZUINode, 'id'> &
	Partial<Pick<ZUINode, NodeDetailKey>>

/** A shallow copy of the node without the detail fields */
export function toNodeSummary(node: ZUINode): ZUINodeSummary {
	const summary: Partial<ZUINode> = { ...node }
	for (const key of NODE_DETAIL_KEYS) {
		delete summary[key]
	}
	return summary as ZUINodeSummary
}

/** The node id and the detail fields the node has */
export function toNodeDetail(node: ZUINode): ZUINodeDetail {
	const detail: ZUINodeDetail = { id: node.id }
	for (const key of NODE_DETAIL_KEYS) {
		if (key in node) {
			;(detail as Record<string, unknown>)[key] = node[key]
		}
	}
	return detail
}
