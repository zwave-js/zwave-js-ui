import compression from 'compression'
import type { Response } from 'express'
import { setImmediate as nextLoop } from 'node:timers/promises'
import { module } from './logger.ts'
import { NDJSON_CONTENT_TYPE } from './shared.ts'

const logger = module('NodesStream')

/** compression's default filter, plus NDJSON which it does not know */
export const compressionFilter: compression.CompressionFilter = (req, res) =>
	compression.filter(req, res) ||
	String(res.getHeader('Content-Type')).startsWith(NDJSON_CONTENT_TYPE)

/** Nodes written before other work on the server gets a turn */
const YIELD_EVERY = 10

/**
 * Longest wait before written nodes leave the compressor, in ms. Each flush
 * resets the gzip dictionary, so flushing per batch would cost bytes.
 */
const FLUSH_INTERVAL_MS = 250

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
 * and a final `end` line. `getNode` is called as each node is written;
 * `undefined` skips a node removed meanwhile.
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

	let lastFlush = 0
	const flush = () => {
		// added by the compression middleware, which buffers otherwise
		;(res as Response & { flush?: () => void }).flush?.()
		lastFlush = Date.now()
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

	await write({ ...meta, type: 'meta', total: ids.length })
	flush()

	const start = Date.now()
	let written = 0
	for (const id of ids) {
		if (closed) {
			logger.debug(
				`Node list closed by the client after ${written}/${ids.length} nodes in ${Date.now() - start} ms`,
			)
			return
		}
		const node = getNode(id)
		if (node === undefined) continue
		await write({ type: 'node', node })
		if (++written % YIELD_EVERY === 0) {
			if (Date.now() - lastFlush >= FLUSH_INTERVAL_MS) flush()
			// let socket events and other requests run between batches
			await nextLoop()
		}
	}

	if (closed) return
	res.end(JSON.stringify({ type: 'end' }) + '\n')
	logger.debug(
		`Node list sent: ${written}/${ids.length} nodes in ${Date.now() - start} ms`,
	)
}

/**
 * Answers a node list request with `nodes` streamed in load order, each one
 * written as `toLine` returns it. A failure
 * before anything was sent answers with a JSON error; after that the
 * connection is cut, so the client sees a list with no `end` line.
 */
export async function sendNodeList<T extends StreamedNode>(
	res: Response,
	nodes: Map<number, T> | undefined,
	meta: Record<string, unknown>,
	onError: (error: Error) => void,
	toLine: (node: T) => unknown = (node) => node,
): Promise<void> {
	const ids = sortNodesForLoad([...(nodes?.values() ?? [])]).map((n) => n.id)
	try {
		await streamNodes(res, meta, ids, (id) => {
			const node = nodes.get(id)
			return node && toLine(node)
		})
	} catch (error) {
		onError(error)
		if (res.headersSent) {
			res.destroy(error)
		} else {
			res.json({ success: false, message: error.message })
		}
	}
}
