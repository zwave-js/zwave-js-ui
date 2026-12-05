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

describe('canSwitchProtocol', () => {
	const { ZWave, ZWaveLongRange } = Protocols

	it('allows switching when both protocols are supported', () => {
		expect(
			canSwitchProtocol({
				protocol: ZWave,
				supportedProtocols: [ZWave, ZWaveLongRange],
			}),
		).toBe(true)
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
	})

	it('allows switching LR entries without supportedProtocols', () => {
		expect(canSwitchProtocol({ protocol: ZWaveLongRange })).toBe(true)
	})

	it('blocks switching Z-Wave entries without supportedProtocols', () => {
		expect(canSwitchProtocol({ protocol: ZWave })).toBe(false)
		expect(
			canSwitchProtocol({ protocol: ZWave, supportedProtocols: null }),
		).toBe(false)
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
		const switched = {
			...entry,
			supportedProtocols: getSupportedProtocols(entry),
			protocol: ZWave,
		}
		expect(canSwitchProtocol(switched)).toBe(true)
	})
})

describe('getSupportedProtocols', () => {
	const { ZWave, ZWaveLongRange } = Protocols

	it('returns the stored list when present', () => {
		expect(
			getSupportedProtocols({
				protocol: ZWave,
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
		expect(getSupportedProtocols({})).toEqual([ZWave])
	})
})
