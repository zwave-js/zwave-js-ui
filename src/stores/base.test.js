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

	it('labels a blank-named node with its ID, without the location', () => {
		const store = useBaseStore()
		store.updateNode({ id: 5, name: '\0', loc: 'Kitchen' })
		expect(store.getNode(5)._name).toBe('NodeID 5')
	})
})
