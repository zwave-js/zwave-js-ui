import { describe, expect, it } from 'vitest'
import { Protocols } from '@zwave-js/core'
import {
	canSwitchProtocol,
	getRoute,
	getSupportedProtocols,
	deviceIdList,
	deviceNameList,
	hasOverlappingEntry,
	isBlankName,
	nodeName,
	requiredRule,
	sharedDeviceValues,
} from './utils.js'

describe('isBlankName', () => {
	it.each([undefined, null, '', '  ', '\0', '\u200b', '\u0007 '])(
		'is true for %j',
		(name) => {
			expect(isBlankName(name)).toBe(true)
		},
	)

	it.each(['Kitchen', '0', ' Lamp\0', '灯'])('is false for %j', (name) => {
		expect(isBlankName(name)).toBe(false)
	})
})

describe('nodeName', () => {
	it('returns the name, falling back to the ID when the name is invisible', () => {
		expect(nodeName({ id: 5, name: 'Kitchen' })).toBe('Kitchen')
		for (const name of [undefined, '', '  ', '\u200b', '\u0007 ']) {
			expect(nodeName({ id: 63, name })).toBe('NodeID 63')
		}
	})
})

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

describe('sharedDeviceValues', () => {
	const a = { id: '37-0-currentValue' }
	const b = { id: '38-0-currentValue' }
	const c = { id: '112-0-1' }
	const devices = [
		{ value: 'dev1', values: [a, b] },
		{ value: 'dev2', values: [b, c] },
		{ value: 'dev3', values: [a, b, c] },
	]

	it('returns all values of a single device id', () => {
		expect(sharedDeviceValues(devices, 'dev1')).toEqual([a, b])
	})

	it('returns only the values all selected devices have', () => {
		expect(sharedDeviceValues(devices, ['dev1', 'dev2'])).toEqual([b])
		expect(sharedDeviceValues(devices, ['dev2', 'dev3'])).toEqual([b, c])
	})

	it('returns nothing when no known device is selected', () => {
		expect(sharedDeviceValues(devices, undefined)).toEqual([])
		expect(sharedDeviceValues(devices, [])).toEqual([])
		expect(sharedDeviceValues(devices, ['nope'])).toEqual([])
	})

	it('ignores devices that are no longer known', () => {
		expect(sharedDeviceValues(devices, ['dev1', 'nope'])).toEqual([a, b])
	})

	it('returns nothing when a selected device has no values', () => {
		const empty = { value: 'dev4', values: [] }
		expect(
			sharedDeviceValues([...devices, empty], ['dev1', 'dev4']),
		).toEqual([])
	})
})

describe('deviceIdList', () => {
	it('wraps a single id and keeps a list as is', () => {
		expect(deviceIdList('dev1')).toEqual(['dev1'])
		expect(deviceIdList(['dev1', 'dev2'])).toEqual(['dev1', 'dev2'])
		expect(deviceIdList(undefined)).toEqual([])
	})
})

describe('requiredRule', () => {
	it('accepts a non-empty list, a truthy value or 0', () => {
		expect(requiredRule(['dev1'])).toBe(true)
		expect(requiredRule('dev1')).toBe(true)
		expect(requiredRule(0)).toBe(true)
	})

	it('rejects an empty list or an empty value', () => {
		const msg = 'This field is required.'
		expect(requiredRule([])).toBe(msg)
		expect(requiredRule('')).toBe(msg)
		expect(requiredRule(undefined)).toBe(msg)
	})
})

describe('deviceNameList', () => {
	const devices = [
		{ value: 'dev1', name: 'Switch' },
		{ value: 'dev2', name: 'Dimmer' },
	]

	it('names a string device (entries saved before multi-device) and a list', () => {
		expect(deviceNameList(devices, 'dev1')).toEqual(['Switch'])
		expect(deviceNameList(devices, ['dev1', 'dev2'])).toEqual([
			'Switch',
			'Dimmer',
		])
		expect(deviceNameList(devices, 'gone')).toEqual(['gone'])
	})
})

describe('hasOverlappingEntry', () => {
	const values = [
		{ device: 'dev1', value: { id: 'v1' } },
		{ device: ['dev2', 'dev3'], value: { id: 'v1' } },
	]

	it('finds another entry with the same value and a shared device', () => {
		const entry = { device: ['dev1', 'dev4'], value: { id: 'v1' } }
		expect(hasOverlappingEntry(values, entry, -1)).toBe(true)
		expect(
			hasOverlappingEntry(values, { ...entry, device: 'dev3' }, -1),
		).toBe(true)
	})

	it('ignores the edited entry itself', () => {
		expect(hasOverlappingEntry(values, values[0], 0)).toBe(false)
	})

	it('ignores other values and other devices', () => {
		expect(
			hasOverlappingEntry(
				values,
				{ device: 'dev1', value: { id: 'v2' } },
				-1,
			),
		).toBe(false)
		expect(
			hasOverlappingEntry(
				values,
				{ device: 'dev4', value: { id: 'v1' } },
				-1,
			),
		).toBe(false)
	})
})
