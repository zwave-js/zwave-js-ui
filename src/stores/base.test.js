import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

describe('base store', () => {
	let useBaseStore

	beforeAll(async () => {
		// the store reads these when it is imported
		vi.stubGlobal('localStorage', { getItem: () => null })
		vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
		useBaseStore = (await import('./base.js')).default
	})

	afterAll(() => {
		vi.unstubAllGlobals()
	})

	beforeEach(() => {
		setActivePinia(createPinia())
	})

	it.each([
		['a plain name', { name: 'Kitchen' }, 'Kitchen'],
		[
			'a name and location',
			{ name: 'Lamp', loc: 'Kitchen' },
			'Lamp (Kitchen)',
		],
		['no name', {}, 'NodeID 5'],
		['a blank name', { name: '\0' }, 'NodeID 5'],
		[
			'a blank name and a location',
			{ name: '\0', loc: 'Kitchen' },
			'NodeID 5',
		],
	])('labels a node with %s', (_, node, label) => {
		const store = useBaseStore()
		store.updateNode({ id: 5, ...node })
		expect(store.getNode(5)._name).toBe(label)
	})
})
