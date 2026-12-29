import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CommandClasses } from '@zwave-js/core'
import { Driver, driverPresets } from 'zwave-js'
import type { PartialZWaveOptions } from 'zwave-js'

describe('#externalSettings', () => {
	let dir: string

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'zui-external-'))
		// the module caches the parsed file, so each test needs a fresh copy
		vi.resetModules()
	})

	afterEach(() => {
		delete process.env.ZWAVE_EXTERNAL_SETTINGS
		rmSync(dir, { recursive: true, force: true })
	})

	describe('#applyExternalDriverSettings()', () => {
		it('disables command classes without wiping other features', async () => {
			const file = join(dir, 'zwave_config.json')
			writeFileSync(
				file,
				JSON.stringify({
					disableCommandClasses: [
						CommandClasses['Climate Control Schedule'],
					],
				}),
			)
			process.env.ZWAVE_EXTERNAL_SETTINGS = file

			const { applyExternalDriverSettings } = await import(
				'../../api/lib/externalSettings.ts'
			)
			const options: PartialZWaveOptions = {
				features: { softReset: false },
			}
			applyExternalDriverSettings(options)
			const driver = new Driver('/dev/null', options)

			expect(driver.options.features.disableCommandClasses).toEqual([
				CommandClasses['Climate Control Schedule'],
			])
			expect(driver.options.features.softReset).toBe(false)
		})
	})

	describe('#getExternalDriverPresets()', () => {
		it('presets override options without wiping their siblings', async () => {
			const file = join(dir, 'zwave_config.json')
			writeFileSync(
				file,
				JSON.stringify({ presets: ['NO_WATCHDOG', 'SAFE_MODE'] }),
			)
			process.env.ZWAVE_EXTERNAL_SETTINGS = file
			const safeModeBefore = JSON.stringify(driverPresets.SAFE_MODE)

			const { getExternalDriverPresets } = await import(
				'../../api/lib/externalSettings.ts'
			)
			const driver = new Driver(
				'/dev/null',
				{
					features: { softReset: false, watchdog: true },
					timeouts: { sendToSleep: 777, response: 1000 },
				},
				...getExternalDriverPresets(),
			)

			expect(driver.options.features.watchdog).toBe(false)
			expect(driver.options.features.softReset).toBe(false)
			expect(driver.options.timeouts.response).toBe(60000)
			expect(driver.options.timeouts.sendToSleep).toBe(777)
			expect(JSON.stringify(driverPresets.SAFE_MODE)).toBe(safeModeBefore)
		})
	})
})
