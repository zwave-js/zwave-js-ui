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
	// stream: true keeps multi-byte characters split across chunks intact
	const decoder = new TextDecoder()
	const split = createLineSplitter()

	for (;;) {
		const { value, done } = await reader.read()
		const text = done
			? decoder.decode()
			: decoder.decode(value, { stream: true })
		for (const line of split(text, done)) {
			onLine(JSON.parse(line))
		}
		if (done) return
	}
}
