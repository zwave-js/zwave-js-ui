import { vi } from 'vitest'

/** Imports the base store with the browser globals it reads stubbed */
export async function importBaseStore() {
	const data = new Map()
	vi.stubGlobal('localStorage', {
		getItem: (k) => data.get(k) ?? null,
		setItem: (k, v) => data.set(k, String(v)),
		removeItem: (k) => data.delete(k),
	})
	// read when the store module loads
	vi.stubGlobal('window', {
		matchMedia: () => ({ matches: false, addEventListener() {} }),
	})
	return (await import('./base.js')).default
}

/** A fetch response whose NDJSON lines the test sends one by one */
export function controlledStream() {
	let controller
	const body = new ReadableStream({
		start(c) {
			controller = c
		},
	})
	const encoder = new TextEncoder()
	return {
		response: new Response(body, {
			headers: { 'Content-Type': 'application/x-ndjson' },
		}),
		send(line) {
			this.sendRaw(JSON.stringify(line) + '\n')
		},
		sendRaw(text) {
			controller.enqueue(encoder.encode(text))
		},
		close() {
			controller.close()
		},
		error(reason) {
			controller.error(reason)
		},
	}
}

/** Serves `streams` in order; an aborted request errors its body, like fetch */
export function fetchServing(streams) {
	return vi.fn(async (url, { signal }) => {
		const s = streams.shift()
		signal.addEventListener('abort', () => s.error(signal.reason))
		return s.response
	})
}

/** A node summary, as the stream sends it */
export const node = (id, extra = {}) => ({ id, name: `n${id}`, ...extra })
