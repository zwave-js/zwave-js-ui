import { describe, expect, it } from 'vitest'
import { createLineSplitter, readNdjson } from './nodesStream'

function responseFrom(chunks) {
	const body = new ReadableStream({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(chunk)
			controller.close()
		},
	})
	return new Response(body)
}

describe('createLineSplitter', () => {
	it('keeps an unfinished line for the next chunk', () => {
		const split = createLineSplitter()
		expect(split('{"a":1}\n{"b"')).toEqual(['{"a":1}'])
		expect(split(':2}\n')).toEqual(['{"b":2}'])
	})

	it('returns the tail when done and skips blank lines', () => {
		const split = createLineSplitter()
		expect(split('{"a":1}\n\n{"b":2}')).toEqual(['{"a":1}'])
		expect(split('', true)).toEqual(['{"b":2}'])
	})
})

describe('readNdjson', () => {
	it('parses lines split across chunks, multi-byte characters included', async () => {
		const bytes = new TextEncoder().encode(
			'{"type":"meta"}\n{"type":"node","node":{"name":"Cucina è"}}\n',
		)
		// split in the middle of "è" (2 bytes) and of a line
		const cut = bytes.indexOf(0xc3) + 1
		const lines = []
		await readNdjson(
			responseFrom([
				bytes.slice(0, 5),
				bytes.slice(5, cut),
				bytes.slice(cut),
			]),
			(line) => lines.push(line),
		)
		expect(lines).toEqual([
			{ type: 'meta' },
			{ type: 'node', node: { name: 'Cucina è' } },
		])
	})

	it('parses a last line without a trailing newline', async () => {
		const lines = []
		await readNdjson(
			responseFrom([new TextEncoder().encode('{"type":"end"}')]),
			(line) => lines.push(line),
		)
		expect(lines).toEqual([{ type: 'end' }])
	})
})
