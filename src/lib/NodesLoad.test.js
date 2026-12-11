import { describe, expect, it } from 'vitest'
import NodesLoad from './NodesLoad'

describe('NodesLoad', () => {
	it('keeps events until the node is streamed, then hands them back in order', () => {
		const load = new NodesLoad()
		load.keep(3, 'updateValue', [{ nodeId: 3, value: 1 }])
		load.keep(3, 'updateValue', [{ nodeId: 3, value: 2 }])

		expect(load.isWaiting(3)).toBe(true)
		expect(load.takeReplays(3).map((e) => e.args[0].value)).toEqual([1, 2])
		expect(load.isWaiting(3)).toBe(false)
		expect(load.takeReplays(3)).toEqual([])
	})

	it('reports as stale only nodes neither streamed nor received live', () => {
		const load = new NodesLoad()
		load.takeReplays(1)
		load.markReceivedFull(5)
		expect(load.staleIds([1, 2, 5])).toEqual([2])
	})
})
