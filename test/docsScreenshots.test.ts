import { describe, expect, it } from 'vitest'
import {
	paddedClip,
	parseArgs,
	assertPreAction,
	selectEntries,
} from '../.claude/skills/refresh-docs-screenshots/lib.mjs'

describe('refresh-docs-screenshots', () => {
	describe('parseArgs()', () => {
		it('reads the flags', () => {
			expect(parseArgs(['--only=a, b,', '--serve'])).toEqual({
				only: ['a', 'b'],
				serve: true,
				help: false,
			})
			expect(parseArgs(['-h']).help).toBe(true)
		})

		it('rejects unknown args', () => {
			expect(() => parseArgs(['--theme=dark'])).toThrow(
				'Unknown arg: --theme=dark',
			)
			expect(() => parseArgs(['--only'])).toThrow('Unknown arg: --only')
		})
	})

	describe('selectEntries()', () => {
		const entries = [{ filename: 'a.png' }, { filename: 'b.png' }]

		it('returns every entry without --only', () => {
			expect(selectEntries(entries, null)).toBe(entries)
		})

		it('keeps the named entries', () => {
			expect(selectEntries(entries, ['b'])).toEqual([
				{ filename: 'b.png' },
			])
		})

		it('rejects an empty list', () => {
			expect(() => selectEntries(entries, [])).toThrow('names no entries')
		})

		it('rejects names no entry has', () => {
			expect(() => selectEntries(entries, ['b', 'c'])).toThrow(
				'Unknown entries: c',
			)
		})
	})

	describe('assertPreAction()', () => {
		const types = ['wait', 'settle']

		it('accepts one known key', () => {
			expect(() => assertPreAction({ wait: '.x' }, types)).not.toThrow()
		})

		it('rejects typos and actions with two keys', () => {
			expect(() => assertPreAction({ wiat: '.x' }, types)).toThrow(
				'unknown preAction',
			)
			expect(() =>
				assertPreAction({ wait: '.x', settle: 1 }, types),
			).toThrow('unknown preAction')
		})
	})

	describe('paddedClip()', () => {
		it('grows the box by the padding on each side', () => {
			expect(
				paddedClip({ x: 100, y: 50, width: 20, height: 10 }, 10),
			).toEqual({ x: 90, y: 40, width: 40, height: 30 })
		})

		it('keeps the box edges when the padding is cut at the page edge', () => {
			expect(
				paddedClip({ x: 4, y: 2, width: 20, height: 10 }, 10),
			).toEqual({ x: 0, y: 0, width: 34, height: 22 })
		})
	})
})
