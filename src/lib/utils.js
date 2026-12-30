import {
	isValidDSK,
	Protocols,
	znifferProtocolDataRateToString,
	isRssiError,
	rssiToString,
} from '@zwave-js/core'

import { getEnumMemberName } from '@zwave-js/shared'
import { ZWaveFrameType, LongRangeFrameType } from 'zwave-js'
import { znifferRegions } from './items'
import { mdiZWave } from '@mdi/js'

export function copy(o) {
	return JSON.parse(JSON.stringify(o))
}

export function noop() {}

/** Escape text for use inside HTML */
export function escapeHtml(value) {
	const entities = {
		'&': '&amp;',
		'<': '&lt;',
		'>': '&gt;',
		'"': '&quot;',
		"'": '&#39;',
	}
	return value.replace(/[&<>"']/g, (character) => entities[character])
}

/** "1 node", "3 nodes" */
export function plural(count, word, many = `${word}s`) {
	return `${count} ${count === 1 ? word : many}`
}

/** True when a name is only whitespace, control (Cc) or format (Cf) characters */
export function isBlankName(name) {
	return /^[\s\p{Cc}\p{Cf}]*$/u.test(name ?? '')
}

/** A node's name, or "NodeID <id>" when the name is blank */
export function nodeName(node) {
	return isBlankName(node.name) ? `NodeID ${node.id}` : node.name
}

export function wait(ms) {
	return new Promise((r) => setTimeout(r, ms))
}

export function padNumber(num, digits) {
	return typeof num === 'number'
		? num.toString().padStart(digits, '0')
		: 'unknown'
}

export function wrapFunc(fn, ...args) {
	return (...args2) => fn(...args2, ...args)
}

export function uuid() {
	return Math.random().toString(36).substring(2, 15)
}

export function readAsBuffer(file) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(reader.result)
		reader.onerror = reject
		reader.readAsArrayBuffer(file)
	})
}

export function parseSecurityClasses(securityClasses, defaultVal) {
	securityClasses = Array.isArray(securityClasses) ? securityClasses : []
	const classes = {
		s2AccessControl: defaultVal,
		s2Authenticated: defaultVal,
		s2Unauthenticated: defaultVal,
		s0Legacy: defaultVal,
	}

	for (const c of securityClasses) {
		switch (c) {
			case 0:
				classes.s2Unauthenticated = true
				break
			case 1:
				classes.s2Authenticated = true
				break
			case 2:
				classes.s2AccessControl = true
				break
			case 7:
				classes.s0Legacy = true
				break
			default:
				break
		}
	}

	return classes
}

export function securityClassesToArray(securityClasses) {
	const classes = []
	securityClasses = securityClasses || {}
	for (const c in securityClasses) {
		if (securityClasses[c] === true) {
			switch (c) {
				case 's2AccessControl':
					classes.push(2)
					break
				case 's2Authenticated':
					classes.push(1)
					break
				case 's2Unauthenticated':
					classes.push(0)
					break
				case 's0Legacy':
					classes.push(7)
					break
				default:
					break
			}
		}
	}

	return classes
}

export function validDsk(dsk) {
	return isValidDSK(dsk) || 'Code not valid'
}

/**
 * Returns true when a string has the shape of a Z-Wave SmartStart QR code that
 * zwave-js accepts. The header, checksum and DSK must be digits; characters
 * after the DSK are tolerated because zwave-js 15.32.4 accepts a float
 * artifact in the application version of some Heatit Z-TRM6 labels.
 */
export function isValidQRCodeString(value) {
	return (
		!!value &&
		value.startsWith('90') &&
		value.length > 52 &&
		/^90\d{50}/.test(value)
	)
}

export function jsonToList(obj, options = {}, level = 0) {
	if (obj === null || obj === undefined) {
		return ''
	}

	if (typeof obj !== 'object') {
		return obj.toString()
	}

	let s = ''
	let indent = '─'.repeat(level)

	const defaultOptions = { suffixes: {}, ignore: [] }

	options = Object.assign(defaultOptions, options)

	const { suffixes, ignore } = options

	if (indent) {
		indent = '└' + indent
	}

	for (const k in obj) {
		if (ignore.includes(k)) {
			continue
		}

		let value = obj[k]
		if (Array.isArray(value)) {
			value = value.join(', ')
		}

		if (value !== '') {
			s +=
				typeof value === 'object'
					? indent + k + '\n' + jsonToList(value, options, level + 1)
					: indent + k + ': ' + value + (suffixes[k] || '') + '\n'
		}
	}

	return s
}

export function validTopic(t) {
	const match = t
		? t.match(/[/a-zA-Z\u00C0-\u024F\u1E00-\u1EFF0-9 _-]+/g)
		: [t]

	return match?.[0] !== t ? 'Only a-zA-Z0-9_- chars are allowed' : true
}

export function deepEqual(a, b) {
	return a === b || JSON.stringify(a) === JSON.stringify(b)
}

export function arraysEqual(a, b) {
	if (a === b) return true
	if (a == null || b == null) return false
	if (a.length !== b.length) return false

	for (let i = 0; i < a.length; ++i) {
		if (a[i] !== b[i]) return false
	}

	return true
}

export function getBatteryDescription(node) {
	return typeof node.batteryLevels !== 'undefined'
		? 'All battery levels: ' +
				Object.values(node.batteryLevels)
					.map((v) => `${v}%`)
					.join(', ')
		: 'Unknown battery level'
}

export function getValueHint(valueId) {
	const { description, list, allowManualEntry, min, max, step } = valueId
	const parts = []

	// list states already describe the value, unless a custom one can be typed
	if (!list || allowManualEntry) {
		if (valueId.default !== undefined) {
			parts.push(`default: ${valueId.default}`)
		}
		if (min !== max) {
			if (min !== undefined) parts.push(`min: ${min}`)
			if (max !== undefined) parts.push(`max: ${max}`)
		}
		// a step of 1 is the norm for integers, only show unusual ones
		if (step !== undefined && step !== 1) {
			parts.push(`step: ${step}`)
		}
	}

	let range = parts.join(', ')
	if (range) {
		range = `(${range.charAt(0).toUpperCase()}${range.slice(1)})`
	}

	return [description, range].filter(Boolean).join(' ')
}

// the [id] prefix shows cc and endpoint, and lets pickers search values by id
export function getValueTitle(valueId) {
	return `[${valueId.id}] ${valueId.label || valueId.id}`
}

export function isUndef(v) {
	return v === undefined || v === null || v === ''
}

export function getProtocol(node) {
	switch (node.protocol) {
		case Protocols.ZWave:
			return 'Z-Wave'
		case Protocols.ZWaveLongRange:
			return 'Z-Wave Long Range'
		default:
			return 'Unknown'
	}
}

/** Protocols supported by a SmartStart provisioning entry */
export function getSupportedProtocols(entry) {
	// entries added by other clients (e.g. Home Assistant) have no supportedProtocols:
	// an LR entry supports both, since LR devices also support Z-Wave Classic
	return (
		entry.supportedProtocols ??
		(entry.protocol === Protocols.ZWaveLongRange
			? [Protocols.ZWave, Protocols.ZWaveLongRange]
			: [Protocols.ZWave])
	)
}

/** Whether a SmartStart provisioning entry can switch between Z-Wave and Z-Wave LR */
export function canSwitchProtocol(entry) {
	const supported = getSupportedProtocols(entry)
	return (
		supported.includes(Protocols.ZWave) &&
		supported.includes(Protocols.ZWaveLongRange)
	)
}

export function getProtocolColor(node, currentTheme) {
	switch (node.protocol) {
		case Protocols.ZWave:
			return currentTheme.info
		case Protocols.ZWaveLongRange:
			return currentTheme.purple
		default:
			return 'grey'
	}
}

export function getRegion(item) {
	return (
		znifferRegions.find((r) => r.value === item?.region)?.text ||
		`Unknown region ${item?.region}`
	)
}
export function getRoute(item, withRssi = false) {
	if (item.corrupted) {
		return ''
	}

	const repRSSI = item.repeaterRSSI || []
	// direct frames have no direction, show them as source → destination
	const inbound = item.direction === 'inbound'
	const dir = inbound ? '←' : '→'
	const hop = item.hop !== undefined ? item.hop : -1
	const route = [
		inbound ? item.destinationNodeId : item.sourceNodeId,
		...(item.repeaters || []),
		inbound ? item.sourceNodeId : item.destinationNodeId,
	].map(
		(r, i) =>
			`${r}${
				withRssi && repRSSI[i - 1] && !isRssiError(repRSSI[i - 1])
					? ` (${rssiToString(repRSSI[i - 1])})`
					: ''
			}`,
	)

	let routeString = ''

	if (hop >= 0) {
		// highlight the hop
		for (let i = 0; i < route.length; i++) {
			routeString += route[i]
			if (i < route.length - 1) {
				if (i === item.failedHop) {
					routeString += ' ! '
				} else {
					routeString += ` ${
						hop === i ? '<b class="text-decoration-underline">' : ''
					}${dir}${hop === i ? '</b>' : ''} `
				}
			}
		}
	} else {
		routeString = route.join(` ${dir} `)
	}

	return routeString
}
export function getType(item) {
	if (item.corrupted) {
		return ''
	}

	if (item.protocol === Protocols.ZWaveLongRange) {
		return getEnumMemberName(LongRangeFrameType, item.type)
	} else {
		return getEnumMemberName(ZWaveFrameType, item.type)
	}
}
export function getRssi(item) {
	if (item.rssi && !isRssiError(item.rssi)) {
		return rssiToString(item.rssi)
	}

	return item.rssiRaw
}
export function getProtocolDataRate(item, withProtocol = true) {
	return item.protocolDataRate !== undefined
		? znifferProtocolDataRateToString(item.protocolDataRate, withProtocol)
		: '---'
}

/**  Human friendly number suffix */
export function humanFriendlyNumber(n, d) {
	const d2 = Math.pow(10, d)
	const s = ' KMGTPE'
	let i = 0
	const c = 1000

	while ((n >= c || n <= -c) && ++i < s.length) n = n / c

	i = i >= s.length ? s.length - 1 : i

	return Math.round(n * d2) / d2 + s[i]
}

export function openInWindow(title, height = 800, width = 600) {
	const newwindow = window.open(
		window.location.href + '/#no-topbar',
		title,
		`height=${height},width=${width},status=no,toolbar:no,scrollbars:no,menubar:no`, // check https://www.w3schools.com/jsref/met_win_open.asp for all available specs
	)
	if (window.focus) {
		newwindow.focus()
	}
}

export function extractFileNameFromResponse(response, defaultName) {
	const contentDisposition = response.headers['content-disposition']
	let filename = defaultName
	if (contentDisposition) {
		const matches = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/.exec(
			contentDisposition,
		)
		if (matches != null && matches[1]) {
			filename = matches[1].replace(/['"]/g, '')
		}
	}
	return filename
}

export function download(url, fileName) {
	const link = document.createElement('a')
	link.href = url
	link.setAttribute('download', fileName)
	document.body.appendChild(link)
	link.click()
	link.remove()
	window.URL.revokeObjectURL(url)
}

export function isPopupWindow() {
	return window.opener !== null && window.opener !== window
}

export function getProtocolIcon(protocol, currentTheme) {
	if (typeof protocol === 'boolean') {
		protocol = protocol ? Protocols.ZWaveLongRange : Protocols.ZWave
	}

	return {
		align: 'center',
		icon: mdiZWave,
		iconStyle: `color: ${getProtocolColor(
			{
				protocol,
			},
			currentTheme,
		)}`,
		description: getProtocol({ protocol }),
	}
}

export function getAssociationAddress(ass) {
	return {
		nodeId: ass.nodeId,
		endpoint: ass.endpoint === null ? undefined : ass.endpoint,
	}
}

// form rule: a non-empty array, a truthy value or 0
export function requiredRule(value) {
	const valid = Array.isArray(value)
		? value.length > 0
		: !!value || value === 0
	return valid || 'This field is required.'
}

// a device values entry stores one device id as a string, several as an array
export function deviceIdList(device) {
	return [].concat(device ?? [])
}

/** Values (matched by id) shared by all the selected devices that are known */
export function sharedDeviceValues(devices, selectedIds) {
	const selected = deviceIdList(selectedIds)
		.map((id) => devices.find((d) => d.value === id))
		.filter(Boolean)
	if (selected.length === 0) return []

	const [first, ...others] = selected
	return first.values.filter((v) =>
		others.every((d) => d.values.some((o) => o.id === v.id)),
	)
}

/** Names of the given device ids, an unknown id is shown as is */
export function deviceNameList(devices, device) {
	return deviceIdList(device).map(
		(id) => devices.find((d) => d.value === id)?.name ?? id,
	)
}

// true when another entry sets the same value for one of the entry devices
export function hasOverlappingEntry(values, entry, editedIndex) {
	const ids = deviceIdList(entry.device)
	return values.some(
		(v, i) =>
			i !== editedIndex &&
			v.value?.id === entry.value?.id &&
			deviceIdList(v.device).some((id) => ids.includes(id)),
	)
}
