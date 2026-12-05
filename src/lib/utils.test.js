import { describe, expect, it } from 'vitest'
import { Protocols } from '@zwave-js/core'
import { canSwitchProtocol, getRoute, getSupportedProtocols } from './utils.js'

describe('getRoute', () => {
	it('shows direct frames from source to destination', () => {
		expect(getRoute({ sourceNodeId: 64, destinationNodeId: 1 })).toBe(
			'64 → 1',
		)
	})

	it('shows outbound routed frames from source to destination', () => {
		expect(
			getRoute({
				sourceNodeId: 1,
				destinationNodeId: 64,
				direction: 'outbound',
				repeaters: [5],
			}),
		).toBe('1 → 5 → 64')
	})

	it('shows inbound routed frames with the source on the right', () => {
		expect(
			getRoute({
				sourceNodeId: 64,
				destinationNodeId: 1,
				direction: 'inbound',
				repeaters: [5],
			}),
		).toBe('1 ← 5 ← 64')
	})
})

const { ZWave, ZWaveLongRange } = Protocols

describe('getSupportedProtocols', () => {
	it('returns the stored list when present', () => {
		expect(
			getSupportedProtocols({
				protocol: ZWaveLongRange,
				supportedProtocols: [ZWaveLongRange],
			}),
		).toEqual([ZWaveLongRange])
	})

	it('infers both protocols for LR entries without a list', () => {
		expect(getSupportedProtocols({ protocol: ZWaveLongRange })).toEqual([
			ZWave,
			ZWaveLongRange,
		])
		expect(
			getSupportedProtocols({
				protocol: ZWaveLongRange,
				supportedProtocols: null,
			}),
		).toEqual([ZWave, ZWaveLongRange])
	})

	it('defaults to Z-Wave Classic for other entries without a list', () => {
		expect(getSupportedProtocols({ protocol: ZWave })).toEqual([ZWave])
		expect(
			getSupportedProtocols({
				protocol: ZWave,
				supportedProtocols: null,
			}),
		).toEqual([ZWave])
		expect(getSupportedProtocols({})).toEqual([ZWave])
	})
})

describe('canSwitchProtocol', () => {
	it('allows switching when both protocols are supported', () => {
		expect(
			canSwitchProtocol({
				protocol: ZWave,
				supportedProtocols: [ZWave, ZWaveLongRange],
			}),
		).toBe(true)
		expect(canSwitchProtocol({ protocol: ZWaveLongRange })).toBe(true)
	})

	it('blocks switching when only one protocol is supported', () => {
		expect(
			canSwitchProtocol({ protocol: ZWave, supportedProtocols: [ZWave] }),
		).toBe(false)
		expect(
			canSwitchProtocol({
				protocol: ZWaveLongRange,
				supportedProtocols: [ZWaveLongRange],
			}),
		).toBe(false)
		expect(canSwitchProtocol({ protocol: ZWave })).toBe(false)
	})

	it('blocks switching when supportedProtocols lacks one protocol', () => {
		expect(
			canSwitchProtocol({ protocol: ZWave, supportedProtocols: [] }),
		).toBe(false)
		expect(
			canSwitchProtocol({
				protocol: ZWaveLongRange,
				supportedProtocols: [],
			}),
		).toBe(false)
		expect(
			canSwitchProtocol({
				protocol: ZWave,
				supportedProtocols: [ZWave, ZWave],
			}),
		).toBe(false)
	})

	it('keeps an inferred LR entry switchable after switching to Z-Wave', () => {
		const entry = { protocol: ZWaveLongRange }
		// mirrors the supportedProtocols pinning in SmartStart.vue parseItems
		const switched = {
			...entry,
			supportedProtocols: getSupportedProtocols(entry),
			protocol: ZWave,
		}
		expect(canSwitchProtocol(switched)).toBe(true)
	})
})
