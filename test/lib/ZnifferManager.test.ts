import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server as SocketServer } from 'socket.io'
import type ZnifferManager from '../../api/lib/ZnifferManager.ts'
import type { ZnifferConfig } from '../../api/lib/ZnifferManager.ts'

describe('ZnifferManager', () => {
	const originalStoreDir = process.env.STORE_DIR
	let storeDir: string
	let ZnifferManagerClass: typeof ZnifferManager

	beforeAll(async () => {
		storeDir = await mkdtemp(join(tmpdir(), 'zui-zniffer-'))
		process.env.STORE_DIR = storeDir
		ZnifferManagerClass = (await import('../../api/lib/ZnifferManager.ts'))
			.default
	})

	afterAll(async () => {
		if (originalStoreDir === undefined) delete process.env.STORE_DIR
		else process.env.STORE_DIR = originalStoreDir
		await rm(storeDir, { recursive: true, force: true })
	})

	describe('saveCaptureToFile', () => {
		it('uses a file name that is valid on Windows', async () => {
			const config = { enabled: false } as ZnifferConfig
			const manager = new ZnifferManagerClass(config, {} as SocketServer)
			// skip the real Zniffer: it needs a serial port
			Object.assign(manager, {
				config: { ...config, enabled: true },
				zniffer: {
					saveCaptureToFile: (filePath: string) =>
						writeFile(filePath, 'capture'),
				},
			})

			const result = await manager.saveCaptureToFile()

			expect(result.name).toMatch(/^zniffer_capture_\d{14}\.zlf$/)
			expect(result.name).not.toMatch(/[<>:"/\\|?*]/)
		})
	})
})
