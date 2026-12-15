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
import { stripVTControlCharacters } from 'node:util'
import {
	USAGE,
	entryName,
	paddedClip,
	parseArgs,
	assertPreAction,
	selectEntries,
} from './lib.mjs'

const SKILL_DIR = path.dirname(fileURLToPath(import.meta.url))
const SEED_DIR = path.join(SKILL_DIR, 'seed')
const REPO_ROOT = path.resolve(SKILL_DIR, '../../..')
const OUT_DIR = path.join(REPO_ROOT, 'docs/_images')
const MANIFEST_PATH = path.join(SKILL_DIR, 'manifest.json')
// the same fixture `npm run dev:settings` writes to store/
const SETTINGS_FIXTURE = path.join(
	REPO_ROOT,
	'test/fixtures/mock-stick-settings.json',
)
const HIDE_TOASTS = '[data-sonner-toaster] { display: none !important; }'
const THEME = 'dark'

const ACTION_TIMEOUT = 10000
const NAVIGATION_TIMEOUT = 30000
const MOCK_START_TIMEOUT = 15000
const BACKEND_START_TIMEOUT = 60000
const KILL_GRACE = 5000

const readSeed = (file) =>
	JSON.parse(readFileSync(path.join(SEED_DIR, file), 'utf8'))
// devices for the page (the driver only lists interviewed ones) and the
// gateway values that use them
const GATEWAY_SEED = readSeed('gateway.json')
// what `exec` preActions get as __seed
const PAGE_SEED = {
	devices: GATEWAY_SEED.devices,
	debugLog: readSeed('debug-log.json'),
	routeHealth: readSeed('route-health.json'),
}

// Exits on --help or a bad argument
function readOptions() {
	try {
		const args = parseArgs(process.argv.slice(2))
		if (args.help) {
			console.log(USAGE)
			process.exit(0)
		}
		const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
		const entries = selectEntries(manifest.entries, args.only)
		const types = Object.keys(ACTIONS)
		for (const e of entries) {
			for (const a of e.preActions || []) assertPreAction(a, types)
		}
		return {
			...args,
			entries,
			viewport: manifest.viewport,
		}
	} catch (e) {
		console.error(`${e.message}\n${USAGE}`)
		process.exit(1)
	}
}

async function main(options) {
	const app = { baseUrl: null, tmp: null, children: [] }
	for (const [sig, code] of [
		['SIGINT', 130],
		['SIGTERM', 143],
	]) {
		process.once(sig, () => {
			void stopApp(app).then(() => process.exit(code))
		})
	}

	await startApp(app)

	// the children keep the process alive until Ctrl+C
	if (options.serve) {
		console.log('Serving, press Ctrl+C to stop')
		return
	}

	const { entries } = options
	let failed = 0
	let browser
	try {
		browser = await chromium.launch()
		for (const entry of entries) {
			try {
				await captureOne(browser, app, entry, options.viewport)
				console.log(`ok       ${entry.filename}`)
			} catch (e) {
				failed++
				console.log(`error    ${entry.filename}`)
				console.log(`  ${e.message.split('\n').join('\n  ')}`)
			}
		}
	} finally {
		await browser?.close()
		await stopApp(app, { keepLogs: failed > 0 })
	}

	console.log(`\n${entries.length - failed}/${entries.length} captured`)
	if (failed) process.exit(2)
}

async function startApp(app) {
	try {
		await fs.access(path.join(REPO_ROOT, 'dist/index.html'))
	} catch {
		throw new Error('dist/ is missing: run `npm run build` first')
	}

	app.tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'zui-screenshots-'))
	const mockPort = await freePort()
	const httpPort = await freePort()
	app.baseUrl = `http://127.0.0.1:${httpPort}`

	try {
		await startMockServer(app, mockPort)
		await startBackend(app, mockPort, httpPort)
	} catch (e) {
		await stopApp(app, { keepLogs: true })
		throw e
	}

	console.log(`App running on ${app.baseUrl}\n`)
}

async function stopApp(app, { keepLogs = false } = {}) {
	await Promise.all(app.children.map(stopChild))
	if (!app.tmp) return
	if (keepLogs) console.error(`Logs kept in ${app.tmp}`)
	else await fs.rm(app.tmp, { recursive: true, force: true })
}

async function startMockServer(app, port) {
	const mock = startChild(app, 'mock-server', [
		// node directly, not `npx mock-server` as in fake-stick, so SIGTERM
		// reaches the server and not an npx wrapper
		path.join(REPO_ROOT, 'node_modules/zwave-js/bin/mock-server.cjs'),
		'-c',
		path.join(SEED_DIR, 'mock-server'),
		'-p',
		String(port),
		// auth is off, so keep both servers off the network
		'-i',
		'127.0.0.1',
	])
	await waitForOutput(mock, 'Server listening', MOCK_START_TIMEOUT)
}

async function startBackend(app, mockPort, httpPort) {
	const storeDir = path.join(app.tmp, 'store')
	await fs.mkdir(storeDir)
	await fs.writeFile(
		path.join(storeDir, 'settings.json'),
		JSON.stringify(await screenshotSettings(mockPort), null, '\t'),
	)
	await fs.copyFile(
		path.join(SEED_DIR, 'scenes.json'),
		path.join(storeDir, 'scenes.json'),
	)

	const backend = startChild(
		app,
		'backend',
		['--experimental-strip-types', 'api/bin/www.ts'],
		{
			// a developer's .env.app or shell could point these elsewhere
			ZWAVE_PORT: '',
			HTTPS: '',
			BASE_PATH: '',
			ZUI_NO_CONSOLE: '',
			ZWAVE_EXTERNAL_SETTINGS: '',
			STORE_DIR: storeDir,
			HOST: '127.0.0.1',
			PORT: String(httpPort),
			FAKE_NODES_FILE: path.join(SEED_DIR, 'fakeNodes.seed.json'),
		},
	)
	// the lines ZwaveClient.loadFakeNodes logs on success and on failure
	await waitForOutput(backend, 'fake nodes from', BACKEND_START_TIMEOUT, [
		'FAKE_NODES_FILE not found',
		'Error while loading fake nodes',
	])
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

// A child process whose output is kept in `output` and in <tmp>/<name>.log
function startChild(app, name, argv, env = {}) {
	const proc = spawn(process.execPath, argv, {
		cwd: REPO_ROOT,
		env: { ...process.env, ...env },
		stdio: ['ignore', 'pipe', 'pipe'],
	})
	const logFile = createWriteStream(path.join(app.tmp, `${name}.log`))
	const child = {
		name,
		proc,
		output: '',
		// 'close' fires after the last stdout/stderr chunk, unlike 'exit'
		closed: once(proc, 'close').then(
			() => new Promise((resolve) => logFile.end(resolve)),
		),
	}
	const log = (chunk) => {
		child.output += chunk
		logFile.write(chunk)
	}
	proc.stdout.on('data', log)
	proc.stderr.on('data', log)
	app.children.push(child)
	return child
}

async function stopChild({ proc, closed }) {
	if (proc.exitCode === null && proc.signalCode === null) {
		proc.kill('SIGTERM')
		const timer = setTimeout(() => proc.kill('SIGKILL'), KILL_GRACE)
		await once(proc, 'exit')
		clearTimeout(timer)
	}
	await closed
}

// Waits for `text` in the child's output; fails early on a `failOn` line or exit
async function waitForOutput(child, text, timeout, failOn = []) {
	const { name, proc } = child
	const end = Date.now() + timeout
	const lines = () =>
		stripVTControlCharacters(child.output).trimEnd().split('\n')
	const fail = (why, shown) =>
		new Error(`${name} ${why}:\n${shown.join('\n')}`)
	while (!child.output.includes(text)) {
		const errorLine = lines().find((l) => failOn.some((f) => l.includes(f)))
		if (errorLine) throw fail('failed', [errorLine])
		if (proc.exitCode !== null || proc.signalCode !== null)
			throw fail(
				`exited (${proc.exitCode ?? proc.signalCode})`,
				lines().slice(-10),
			)
		if (Date.now() > end)
			throw fail(
				`logged no "${text}" in ${timeout}ms`,
				lines().slice(-10),
			)
		await sleep(200)
	}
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

// Functions that run in the page, by the global name `exec` preActions use.
// They are copied in as source, so they call each other by function name.
const PAGE_HELPERS = {
	__findComponent: findComponent,
	__openNode: openNode,
	__writeDebugLog: writeDebugLog,
	__showRouteHealth: showRouteHealth,
	__store: pageStore,
}

// A page in a fresh context: dark theme, toasts hidden, PAGE_HELPERS and __seed set
async function newPage(browser, viewport) {
	// colorScheme also drives prefers-color-scheme, for the 'system' fallback
	const ctx = await browser.newContext({ viewport, colorScheme: THEME })
	await ctx.addInitScript((t) => {
		localStorage.setItem('colorScheme', t)
	}, THEME)
	await ctx.addInitScript({
		content: [
			...Object.entries(PAGE_HELPERS).map(
				([name, fn]) => `${fn}\nwindow.${name} = ${fn.name}`,
			),
			`window.__seed = ${JSON.stringify(PAGE_SEED)}`,
		].join('\n'),
	})
	return ctx.newPage()
}

// Throws with the failing preAction named and a screenshot of the page kept
async function captureOne(browser, app, entry, viewport) {
	const page = await newPage(browser, viewport)
	try {
		await gotoRoute(page, `${app.baseUrl}/#${entry.route}`)
		for (const [i, a] of (entry.preActions || []).entries()) {
			try {
				await runAction(page, a)
			} catch (e) {
				e.message = `preAction ${i + 1} ${JSON.stringify(a)}: ${e.message}`
				throw e
			}
		}
		await fs.mkdir(OUT_DIR, { recursive: true })
		await takeScreenshot(page, entry, path.join(OUT_DIR, entry.filename))
	} catch (e) {
		// Playwright puts the selector and call log on the following lines
		const lines = (e.message || String(e)).split('\n').slice(0, 3)
		const shot = path.join(app.tmp, `${entryName(entry.filename)}.fail.png`)
		await page.screenshot({ path: shot }).then(
			() => lines.push(`page at failure: ${shot}`),
			() => {},
		)
		throw new Error(lines.join('\n'), { cause: e })
	} finally {
		await page.context().close()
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
	const pending = [document.querySelector('#app')?._vnode]
	while (pending.length) {
		const vnode = pending.pop()
		if (!vnode) continue
		if (vnode.component) {
			if (match(vnode.component.proxy)) return vnode.component.proxy
			pending.push(vnode.component.subTree)
		}
		if (Array.isArray(vnode.children)) pending.push(...vnode.children)
		if (vnode.suspense) pending.push(vnode.suspense.activeBranch)
	}
}

// Runs in the page: opens a node's panel on the mesh, as a click on it would
function openNode(id) {
	const graph = findComponent((c) => c?.network && c.allNodes)
	graph.$emit(
		'node-click',
		graph.allNodes.find((n) => n.id === id),
	)
}

// Runs in the page: logs the lines through the backend's own loggers (via the
// driver function API), so the Debug page shows them as it shows real logs
async function writeDebugLog(lines) {
	const app = findComponent((c) => typeof c?.apiRequest === 'function')
	const view = findComponent(
		(c) => Array.isArray(c?.debug) && 'debugActive' in c,
	)
	const code = `const { module } = this.require('./logger.ts')
for (const l of ${JSON.stringify(lines)}) {
	if (l.node) driver.controllerLog.logNode(l.node, l)
	else module(l.module).log(l.level, l.message)
}`
	const res = await app.apiRequest('driverFunction', [code], {})
	if (!res.success) throw new Error(`driverFunction: ${res.message}`)

	// keep only the seeded lines, not the API call's own log lines around them
	const firstLine = (l) => l.message.split('\n')[0]
	// the call's own log line quotes the code, so skip it
	const has = (text) => (chunk) =>
		chunk.includes(text) && !chunk.includes('driverFunction')
	const last = firstLine(lines.at(-1))
	for (let i = 0; i < 50 && !view.debug.some(has(last)); i++) {
		await new Promise((resolve) => setTimeout(resolve, 100))
	}
	view.debug.splice(view.debug.findLastIndex(has(last)) + 1)
	view.debug.splice(0, view.debug.findIndex(has(firstLine(lines[0]))))
}

// Runs in the page: fills the health check dialog with a finished Route check,
// since fake nodes can't run one
function showRouteHealth({ targetNode, dialog }) {
	const d = findComponent(
		(c) => typeof c?.checkHealth === 'function' && c.activeNode,
	)
	Object.assign(d, dialog, {
		targetNode: d.nodes.find((n) => n.id === targetNode),
	})
}

// vue-router runs in hash mode; toasts are hidden so none leak into a shot
async function gotoRoute(page, url) {
	await page.goto(url, {
		waitUntil: 'domcontentloaded',
		timeout: NAVIGATION_TIMEOUT,
	})
	await page.addStyleTag({ content: HIDE_TOASTS })
}

async function takeScreenshot(page, entry, outPath) {
	const clip = entry.clip
	if (!clip) return page.screenshot({ path: outPath })
	if (typeof clip === 'string') {
		return page.locator(clip).first().screenshot({ path: outPath })
	}
	const box = await page.locator(clip.selector).first().boundingBox()
	if (!box) throw new Error(`clip selector matched no box: ${clip.selector}`)
	await page.screenshot({
		path: outPath,
		clip: paddedClip(box, clip.padding ?? 0),
	})
}

const ACTIONS = {
	wait: (page, selector) =>
		page
			.locator(selector)
			.first()
			.waitFor({ state: 'visible', timeout: ACTION_TIMEOUT }),
	click: (page, selector) =>
		page.locator(selector).first().click({ timeout: ACTION_TIMEOUT }),
	settle: (page, ms) => page.waitForTimeout(ms),
	exec: (page, js) => page.evaluate(`(async () => { ${js} })()`),
}

async function runAction(page, action) {
	const [type] = Object.keys(action)
	await ACTIONS[type](page, action[type])
}

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

main(readOptions()).catch((e) => {
	console.error(e.message)
	process.exit(1)
})
