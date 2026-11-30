import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

// Set before the app config module loads: a relative path with a trailing slash
const testStoreDir = await mkdtemp(join(tmpdir(), 'zui-store-dir-'))
process.env.STORE_DIR = relative(process.cwd(), testStoreDir) + '/'

const { storeDir } = await import('../../api/config/app.ts')
const { resolveSafeStorePath } = await import('../../api/lib/utils.ts')

describe('storeDir', () => {
	afterAll(async () => {
		await rm(testStoreDir, { recursive: true, force: true })
	})

	it('is absolute when STORE_DIR is relative', () => {
		expect(storeDir).toBe(testStoreDir)
	})

	it('allows store paths when STORE_DIR is relative', async () => {
		await expect(
			resolveSafeStorePath('settings.json', storeDir),
		).resolves.toBe(join(testStoreDir, 'settings.json'))
	})
})
