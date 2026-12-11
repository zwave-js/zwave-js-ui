import { NDJSON_CONTENT_TYPE } from '@server/lib/shared'
import { API_BASE_URL } from '../apis/baseUrl'

/** A node list that sends nothing for this long is given up, in ms */
export const NODES_IDLE_TIMEOUT_MS = 30000

/**
 * Returns a function that takes text chunks and returns the complete lines
 * seen so far; an unfinished line is kept until the next chunk.
 * Call it with `done = true` after the last chunk to get the tail.
 */
export function createLineSplitter() {
	let tail = ''
	return (chunk, done = false) => {
		const parts = (tail + chunk).split('\n')
		tail = done ? '' : parts.pop()
		return parts.filter((line) => line.trim() !== '')
	}
}

/**
 * Reads an NDJSON `Response` body and calls `onLine` with each parsed line,
 * as soon as it arrives.
 */
export async function readNdjson(response, onLine) {
	const reader = response.body.getReader()
	const decoder = new TextDecoder()
	const split = createLineSplitter()

	for (;;) {
		const { value, done } = await reader.read()
		const text = done
			? decoder.decode()
			: // stream: true keeps multi-byte characters split across chunks intact
				decoder.decode(value, { stream: true })
		for (const line of split(text, done)) {
			onLine(JSON.parse(line))
		}
		if (done) return
	}
}

/**
 * Fetches the node list (`GET /api/nodes`) and calls `onLine` with each
 * meta and node line as it arrives. `full` asks for whole nodes instead of
 * summaries. Throws if the list is cut short or stalls; an error with
 * `code === 3` means auth failed.
 */
export async function fetchNodesList({ full = false, signal, onLine }) {
	// aborts on the caller's signal, or when nothing arrives for a while
	const controller = new AbortController()
	const abort = () => controller.abort(signal.reason)
	signal?.addEventListener('abort', abort)
	let idleTimer
	const touch = () => {
		clearTimeout(idleTimer)
		idleTimer = setTimeout(
			() =>
				controller.abort(
					new Error(
						'Node list stopped arriving: a proxy may be buffering /api/nodes',
					),
				),
			NODES_IDLE_TIMEOUT_MS,
		)
	}

	try {
		touch()
		const response = await fetch(
			`${API_BASE_URL}/nodes${full ? '?full=1' : ''}`,
			{
				signal: controller.signal,
				headers: { Accept: NDJSON_CONTENT_TYPE },
			},
		)
		const type = response.headers.get('Content-Type') ?? ''
		if (!response.ok || !type.startsWith(NDJSON_CONTENT_TYPE)) {
			// errors, auth and rate limits included, come back as a JSON body;
			// a proxy in front may answer with anything else
			const body = type.startsWith('application/json')
				? await response.json()
				: {}
			throw Object.assign(
				new Error(body.message ?? `HTTP ${response.status}`),
				{ code: body.code },
			)
		}

		let ended = false
		try {
			await readNdjson(response, (line) => {
				touch()
				if (line.type === 'end') ended = true
				else onLine(line)
			})
		} catch (error) {
			// a proxy can cut the list in the middle of a line
			if (error instanceof SyntaxError) {
				throw new Error('Node list was cut short or is malformed', {
					cause: error,
				})
			}
			throw error
		}
		if (!ended) {
			throw new Error('Node list ended before it was complete')
		}
	} finally {
		clearTimeout(idleTimer)
		signal?.removeEventListener('abort', abort)
		// stops the download when reading failed, so a retry does not overlap it
		controller.abort()
	}
}
