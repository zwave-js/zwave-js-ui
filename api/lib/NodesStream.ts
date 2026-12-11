import compression from 'compression'
import type { Response } from 'express'
import { setImmediate as nextLoop } from 'node:timers/promises'

export const NDJSON_CONTENT_TYPE = 'application/x-ndjson'

/** compression's default filter, plus NDJSON which it does not know */
export const compressionFilter: compression.CompressionFilter = (req, res) =>
	compression.filter(req, res) ||
	String(res.getHeader('Content-Type')).startsWith(NDJSON_CONTENT_TYPE)

/** Nodes written between two flushes of the compressed output */
const FLUSH_EVERY = 10

export type NodesStreamLine =
	| ({ type: 'meta'; total: number } & Record<string, unknown>)
	| { type: 'node'; node: unknown }
	| { type: 'end' }

interface StreamedNode {
	id: number
	isControllerNode?: boolean
	virtual?: boolean
}

/** Controller first, then physical nodes by id, then virtual nodes */
export function sortNodesForLoad<T extends StreamedNode>(nodes: T[]): T[] {
	const rank = (n: T) => (n.isControllerNode ? 0 : n.virtual ? 2 : 1)
	return [...nodes].sort((a, b) => rank(a) - rank(b) || a.id - b.id)
}

/**
 * Writes the node list as NDJSON: one `meta` line, one `node` line per node
 * and a final `end` line. Each node is read with `getNode` right before it is
 * written, so it is as fresh as possible; `undefined` means it was removed.
 */
export async function streamNodes(
	res: Response,
	meta: Record<string, unknown>,
	ids: number[],
	getNode: (id: number) => unknown,
): Promise<void> {
	let closed = false
	let onWritable: (() => void) | undefined
	// one listener for the whole stream: compression forwards `drain`
	// listeners to its zlib stream but never removes them
	res.on('drain', () => onWritable?.())
	res.on('close', () => {
		closed = true
		onWritable?.()
	})

	res.status(200)
	res.setHeader('Content-Type', `${NDJSON_CONTENT_TYPE}; charset=utf-8`)
	res.setHeader('Cache-Control', 'no-store')
	// asks buffering proxies (nginx) to pass lines through as they come
	res.setHeader('X-Accel-Buffering', 'no')

	const flush = async () => {
		// added by the compression middleware, which buffers otherwise
		;(res as Response & { flush?: () => void }).flush?.()
		// let socket events and other requests run between batches
		await nextLoop()
	}

	const write = async (line: NodesStreamLine) => {
		if (res.write(JSON.stringify(line) + '\n') || closed) return
		await new Promise<void>((resolve) => {
			onWritable = () => {
				onWritable = undefined
				resolve()
			}
		})
	}

	await write({ type: 'meta', total: ids.length, ...meta })
	await flush()

	let written = 0
	for (const id of ids) {
		if (closed) return
		const node = getNode(id)
		if (node === undefined) continue
		await write({ type: 'node', node })
		if (++written % FLUSH_EVERY === 0) await flush()
	}

	if (!closed) res.end(JSON.stringify({ type: 'end' }) + '\n')
}
