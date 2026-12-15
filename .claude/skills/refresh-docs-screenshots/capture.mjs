#!/usr/bin/env node
// Starts a throwaway Z-Wave JS UI (temp STORE_DIR, free ports, seeded data),
// captures the docs/_images entries in manifest.json, then stops it again.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createWriteStream, readFileSync } from 'node:fs'
import fs from 'node:fs/promises'
import { createServer } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_DIR = path.dirname(fileURLToPath(import.meta.url))
const SEED_DIR = path.join(SKILL_DIR, 'seed')
const REPO_ROOT = path.resolve(SKILL_DIR, '../../..')
const OUT_DIR = path.join(REPO_ROOT, 'docs/_images')
const MANIFEST_PATH = path.join(SKILL_DIR, 'manifest.json')
const SETTINGS_FIXTURE = path.join(
	REPO_ROOT,
	'test/fixtures/mock-stick-settings.json',
)
const HIDE_TOASTS = '[data-sonner-toaster] { display: none !important; }'
// devices for the page (the driver only lists interviewed ones) and the
// gateway values that use them
const GATEWAY_SEED = JSON.parse(
	readFileSync(path.join(SEED_DIR, 'gateway.json'), 'utf8'),
)

const USAGE = `Usage: node capture.mjs [options]
  --only=name1,name2       Only capture these entries (filename minus .png)
  --theme=dark|light|both  Override per-entry themes
  --dry-run                Run preActions but skip writing PNGs
  --list                   Print entry names and exit
  --serve                  Start the throwaway app and keep it running
                           (to try selectors for new manifest entries)
  -h, --help               Show this help

Env:
  SCREENSHOT_BASE_URL  Capture from an app you already run instead of
                       starting a throwaway one`

const args = parseArgs(process.argv.slice(2))
if (args.help) {
	console.log(USAGE)
	process.exit(0)
}

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
const defaults = manifest.defaults || {}
const allEntries = manifest.entries || []

if (args.list) {
	for (const e of allEntries) console.log(stripPng(e.filename))
	process.exit(0)
}

const unknown = (args.only || []).filter(
	(n) => !allEntries.some((e) => stripPng(e.filename) === n),
)
if (unknown.length) {
	console.error(`Unknown entries: ${unknown.join(', ')} (see --list)`)
	process.exit(1)
}
if (args.theme && !['dark', 'light', 'both'].includes(args.theme)) {
	console.error(`Invalid --theme: ${args.theme}\n${USAGE}`)
	process.exit(1)
}

const entries = args.only
	? allEntries.filter((e) => args.only.includes(stripPng(e.filename)))
	: allEntries

if (!entries.some((e) => resolveThemes(e, args.theme).length)) {
	console.error('No matching manifest entries.')
	process.exit(1)
}

let stack
let browser
// set by startStack as soon as there is something to clean up
let cleanup = async () => {}

void main()

async function main() {
	for (const sig of ['SIGINT', 'SIGTERM']) {
		process.once(sig, () => {
			void cleanup().then(() => process.exit(130))
		})
	}

	stack = process.env.SCREENSHOT_BASE_URL
		? { baseUrl: process.env.SCREENSHOT_BASE_URL, stop: async () => {} }
		: await startStack()

	if (args.serve) {
		console.log('Serving, press Ctrl+C to stop')
		return
	}

	const results = []
	let failed = []
	try {
		browser = await chromium.launch()
		for (const entry of entries) {
			for (const theme of resolveThemes(entry, args.theme)) {
				const filename = pickFilename(entry, theme)
				const out = path.join(OUT_DIR, filename)
				const status = await captureOne(entry, theme, out)
				results.push({ filename, theme, status })
				console.log(`${status.padEnd(12)} ${filename} (${theme})`)
			}
		}
		failed = results.filter((r) => r.status.startsWith('error'))
	} finally {
		await browser?.close()
		await stack.stop({ keepLogs: failed.length > 0 })
	}

	console.log(
		`\n${results.length - failed.length}/${results.length} captured`,
	)
	if (failed.length) process.exit(2)
}

async function startStack() {
	try {
		await fs.access(path.join(REPO_ROOT, 'dist/index.html'))
	} catch {
		throw new Error('dist/ is missing: run `npm run build` first')
	}

	const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'zui-screenshots-'))
	const storeDir = path.join(tmp, 'store')
	const mockPort = await freePort()
	const httpPort = await freePort()
	const baseUrl = `http://127.0.0.1:${httpPort}`

	const children = []
	const stop = async ({ keepLogs = false } = {}) => {
		await Promise.all(children.map(stopChild))
		if (keepLogs) console.error(`Logs kept in ${tmp}`)
		else await fs.rm(tmp, { recursive: true, force: true })
	}
	cleanup = stop

	try {
		await fs.mkdir(storeDir)
		await fs.writeFile(
			path.join(storeDir, 'settings.json'),
			JSON.stringify(await screenshotSettings(mockPort), null, '\t'),
		)
		await fs.copyFile(
			path.join(SEED_DIR, 'scenes.json'),
			path.join(storeDir, 'scenes.json'),
		)

		const mock = startChild(
			'mock-server',
			[
				path.join(
					REPO_ROOT,
					'node_modules/zwave-js/bin/mock-server.cjs',
				),
				'-c',
				path.join(SEED_DIR, 'mock-server'),
				'-p',
				String(mockPort),
				// auth is off, so keep both servers off the network
				'-i',
				'127.0.0.1',
			],
			{},
			tmp,
		)
		children.push(mock)
		await waitForOutput(mock, 'Server listening', 15000)

		const backend = startChild(
			'backend',
			['--experimental-strip-types', 'api/bin/www.ts'],
			{
				STORE_DIR: storeDir,
				HOST: '127.0.0.1',
				PORT: String(httpPort),
				FAKE_NODES_FILE: path.join(SEED_DIR, 'fakeNodes.seed.json'),
			},
			tmp,
		)
		children.push(backend)
		await waitForHttp(baseUrl, 60000)
		await waitForOutput(backend, 'fake nodes from', 60000)
	} catch (e) {
		await stop({ keepLogs: true })
		throw e
	}

	console.log(`App running on ${baseUrl}, store in ${storeDir}\n`)
	return { baseUrl, stop }
}

// The shared mock-stick fixture, minus anything that adds dialogs, toasts or
// background work to the screenshots
async function screenshotSettings(mockPort) {
	const settings = JSON.parse(await fs.readFile(SETTINGS_FIXTURE, 'utf8'))
	Object.assign(settings.zwave, {
		port: `tcp://127.0.0.1:${mockPort}`,
		// the Debug page only shows log lines, so keep them in memory
		logToFile: false,
		serverEnabled: false,
		enableStatistics: false,
	})
	Object.assign(settings.gateway, {
		hassDiscovery: false,
		logToFile: false,
		authEnabled: false,
		disableChangelog: true,
		notifyNewVersions: false,
	})
	settings.gateway.values = GATEWAY_SEED.values
	settings.mqtt.disabled = true
	Object.assign(settings.backup, {
		enabled: false,
		storeBackup: false,
		nvmBackup: false,
	})
	return settings
}

function startChild(name, argv, env, logDir) {
	const child = spawn(process.execPath, argv, {
		cwd: REPO_ROOT,
		env: { ...process.env, ...env },
		stdio: ['ignore', 'pipe', 'pipe'],
	})
	child.name = name
	child.output = ''
	child.logFile = createWriteStream(path.join(logDir, `${name}.log`))
	const log = (chunk) => {
		child.output += chunk
		child.logFile.write(chunk)
	}
	child.stdout.on('data', log)
	child.stderr.on('data', log)
	// 'close' fires after the last stdout/stderr chunk, unlike 'exit'
	child.closed = once(child, 'close').then(
		() => new Promise((resolve) => child.logFile.end(resolve)),
	)
	return child
}

async function stopChild(child) {
	if (child.exitCode === null && child.signalCode === null) {
		child.kill('SIGTERM')
		const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
		await once(child, 'exit')
		clearTimeout(timer)
	}
	await child.closed
}

async function waitForOutput(child, text, timeout) {
	const end = Date.now() + timeout
	while (!child.output.includes(text)) {
		if (child.exitCode !== null || child.signalCode !== null)
			throw new Error(`${child.name} exited`)
		if (Date.now() > end)
			throw new Error(`${child.name}: no "${text}" within ${timeout}ms`)
		await sleep(200)
	}
}

async function waitForHttp(url, timeout) {
	const end = Date.now() + timeout
	while (Date.now() < end) {
		try {
			if ((await fetch(url)).ok) return
		} catch {
			// not listening yet
		}
		await sleep(500)
	}
	throw new Error(`${url} did not answer within ${timeout}ms`)
}

function freePort() {
	return new Promise((resolve, reject) => {
		const server = createServer()
		server.once('error', reject)
		server.listen(0, '127.0.0.1', () => {
			const { port } = server.address()
			server.close(() => resolve(port))
		})
	})
}

async function captureOne(entry, theme, outPath) {
	const viewport = entry.viewport || defaults.viewport
	// colorScheme also drives prefers-color-scheme, for the 'system' fallback
	const ctx = await browser.newContext({ viewport, colorScheme: theme })
	await ctx.addInitScript((t) => {
		localStorage.setItem('colorScheme', t)
	}, theme)
	await ctx.addInitScript({
		content: [
			`window.__findComponent = ${findComponent.toString()}`,
			`window.__store = ${pageStore.toString()}`,
			`window.__seed = ${JSON.stringify({ devices: GATEWAY_SEED.devices })}`,
		].join('\n'),
	})
	const page = await ctx.newPage()
	try {
		await gotoRoute(page, `${stack.baseUrl}/#${entry.route}`)
		if (defaults.settleAfterRoute) {
			await page.waitForTimeout(defaults.settleAfterRoute)
		}
		for (const [i, a] of (entry.preActions || []).entries()) {
			try {
				await runAction(page, a)
			} catch (e) {
				e.message = `preAction ${i + 1} ${JSON.stringify(a)}: ${e.message}`
				throw e
			}
		}
		if (args.dryRun) return 'dry-run'
		await fs.mkdir(path.dirname(outPath), { recursive: true })
		const existed = await fileExists(outPath)
		await takeScreenshot(page, entry, outPath)
		return existed ? 'updated' : 'new'
	} catch (e) {
		// Playwright puts the selector and call log on the following lines
		const msg = (e.message || String(e)).split('\n').slice(0, 3)
		return `error: ${msg.join('\n  ')}`
	} finally {
		await ctx.close()
	}
}

// Runs in the page: the Pinia 'base' store, for `exec` preActions
function pageStore() {
	return document
		.querySelector('#app')
		.__vue_app__.config.globalProperties.$pinia._s.get('base')
}

// Runs in the page: first mounted component whose proxy matches (production builds don't set app._instance)
function findComponent(match) {
	const stack = [document.querySelector('#app')?._vnode]
	while (stack.length) {
		const vnode = stack.pop()
		if (!vnode) continue
		if (vnode.component) {
			if (match(vnode.component.proxy)) return vnode.component.proxy
			stack.push(vnode.component.subTree)
		}
		if (Array.isArray(vnode.children)) stack.push(...vnode.children)
		if (vnode.suspense) stack.push(vnode.suspense.activeBranch)
	}
}

// vue-router runs in hash mode; toasts are hidden so none leak into a shot
async function gotoRoute(page, url) {
	await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
	await page.addStyleTag({ content: HIDE_TOASTS })
}

// `entry.clip`: a selector (element box), { selector, padding } (element box
// grown by padding px, for badges that overflow it) or an { x, y, width, height } rect
async function takeScreenshot(page, entry, outPath) {
	const clip = entry.clip
	if (typeof clip === 'string') {
		await page.locator(clip).first().screenshot({ path: outPath })
	} else if (clip?.selector) {
		const box = await page.locator(clip.selector).first().boundingBox()
		if (!box)
			throw new Error(`clip selector matched no box: ${clip.selector}`)
		const pad = clip.padding ?? 0
		const x = Math.max(0, box.x - pad)
		const y = Math.max(0, box.y - pad)
		await page.screenshot({
			path: outPath,
			clip: {
				x,
				y,
				width: box.x + box.width + pad - x,
				height: box.y + box.height + pad - y,
			},
		})
	} else if (clip) {
		await page.screenshot({ path: outPath, clip })
	} else {
		await page.screenshot({ path: outPath })
	}
}

async function runAction(page, a) {
	if (a.wait) {
		await page
			.locator(a.wait)
			.first()
			.waitFor({ state: 'visible', timeout: 10000 })
	} else if (a.click) {
		const opts = { timeout: 10000 }
		if (a.position) opts.position = a.position
		await page.locator(a.click).first().click(opts)
	} else if (a.settle != null) {
		await page.waitForTimeout(a.settle)
	} else if (a.scrollTo) {
		await page
			.locator(a.scrollTo)
			.first()
			.scrollIntoViewIfNeeded({ timeout: 10000 })
	} else if (a.exec) {
		await page.evaluate(`(async () => { ${a.exec} })()`)
	} else if (a.clearAppState) {
		await page.evaluate(() => {
			const keep = localStorage.getItem('colorScheme')
			localStorage.clear()
			if (keep != null) localStorage.setItem('colorScheme', keep)
		})
		await gotoRoute(page, page.url())
	} else {
		throw new Error(`unknown preAction: ${JSON.stringify(a)}`)
	}
}

function resolveThemes(entry, override) {
	const base = entry.themes || defaults.themes || ['dark']
	if (!override || override === 'both') return base
	return base.includes(override) ? [override] : []
}

function pickFilename(entry, theme) {
	if (theme === 'light' && entry.lightFilename) return entry.lightFilename
	return entry.filename
}

function stripPng(s) {
	return s.replace(/\.png$/, '')
}

async function fileExists(p) {
	return fs.access(p).then(
		() => true,
		() => false,
	)
}

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

function parseArgs(argv) {
	const out = {
		only: null,
		theme: null,
		dryRun: false,
		list: false,
		serve: false,
		help: false,
	}
	for (const a of argv) {
		if (a === '--dry-run') out.dryRun = true
		else if (a === '--list') out.list = true
		else if (a === '--serve') out.serve = true
		else if (a === '--help' || a === '-h') out.help = true
		else if (a.startsWith('--only='))
			out.only = a
				.slice(7)
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean)
		else if (a.startsWith('--theme=')) out.theme = a.slice(8)
		else {
			console.error(`Unknown arg: ${a}\n${USAGE}`)
			process.exit(1)
		}
	}
	return out
}
