// Pure helpers for capture.mjs, kept apart so they can be unit-tested

export const USAGE = `Usage: node capture.mjs [options]
  --only=name1,name2       Only capture these entries (filename minus .png)
  --dry-run                Run preActions but skip writing PNGs
  --list                   Print entry names and exit
  --serve                  Start the throwaway app and keep it running
                           (to try selectors for new manifest entries)
  -h, --help               Show this help`

/** @param {string[]} argv */
export function parseArgs(argv) {
	const out = {
		only: null,
		dryRun: false,
		list: false,
		serve: false,
		help: false,
	}
	const ONLY_PREFIX = '--only='
	for (const a of argv) {
		if (a === '--dry-run') out.dryRun = true
		else if (a === '--list') out.list = true
		else if (a === '--serve') out.serve = true
		else if (a === '--help' || a === '-h') out.help = true
		else if (a.startsWith(ONLY_PREFIX))
			out.only = a
				.slice(ONLY_PREFIX.length)
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean)
		else throw new Error(`Unknown arg: ${a}`)
	}
	return out
}

/** @param {string} filename */
export function entryName(filename) {
	return filename.replace(/\.png$/, '')
}

/**
 * The entries named in `only` (all of them when it's null). Throws on an
 * empty list or a name no entry has, so a typo can't end in an empty,
 * successful run.
 * @template {{ filename: string }} E
 * @param {E[]} entries
 * @param {string[] | null} only
 */
export function selectEntries(entries, only) {
	if (!only) return entries
	if (!only.length) throw new Error('--only names no entries')
	const unknown = only.filter(
		(n) => !entries.some((e) => entryName(e.filename) === n),
	)
	if (unknown.length) {
		throw new Error(`Unknown entries: ${unknown.join(', ')} (see --list)`)
	}
	return entries.filter((e) => only.includes(entryName(e.filename)))
}

/**
 * An element's box grown by `pad` px on each side, cut at the page's top and
 * left edges.
 * @param {{ x: number, y: number, width: number, height: number }} box
 * @param {number} pad
 */
export function paddedClip(box, pad) {
	const x = Math.max(0, box.x - pad)
	const y = Math.max(0, box.y - pad)
	return {
		x,
		y,
		width: box.x + box.width + pad - x,
		height: box.y + box.height + pad - y,
	}
}

export const PREACTION_TYPES = ['wait', 'click', 'settle', 'exec']

/**
 * The type of a preAction (its one key), so a manifest typo fails before the
 * app starts.
 * @param {Record<string, unknown>} action
 */
export function preActionType(action) {
	const [type, ...rest] = Object.keys(action)
	if (rest.length || !PREACTION_TYPES.includes(type)) {
		throw new Error(`unknown preAction: ${JSON.stringify(action)}`)
	}
	return type
}
