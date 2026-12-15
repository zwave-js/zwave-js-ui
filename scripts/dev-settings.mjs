// Writes store/settings.json pointing at the mock stick (`npm run fake-stick`).
// Usage: npm run dev:settings [-- --mqtt] [-- --force]
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

async function main() {
	const args = process.argv.slice(2)
	const force = args.includes('--force')
	const withMqtt = args.includes('--mqtt')

	const fixture = new URL(
		'../test/fixtures/mock-stick-settings.json',
		import.meta.url,
	)
	const storeDir = process.env.STORE_DIR || 'store'
	const target = path.join(storeDir, 'settings.json')

	const exists = await access(target).then(
		() => true,
		() => false,
	)
	if (exists && !force) {
		console.error(`${target} already exists, pass --force to overwrite it`)
		process.exit(1)
	}

	const settings = JSON.parse(await readFile(fixture, 'utf8'))
	// Without a broker the MQTT client keeps reconnecting every few seconds
	if (!withMqtt) settings.mqtt.disabled = true

	await mkdir(storeDir, { recursive: true })
	await writeFile(target, JSON.stringify(settings, null, '\t') + '\n')
	console.log(`Wrote ${target} (MQTT ${withMqtt ? 'enabled' : 'disabled'})`)
}

void main()
