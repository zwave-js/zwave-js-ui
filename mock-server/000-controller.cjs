// @ts-check
// Workaround for https://github.com/zwave-js/zwave-js/issues/9621: the mock
// server hands raw TCP chunks to the mock controller, which crashes when an
// ACK and the next frame arrive in one chunk. The fleet's traffic hits this
// within a minute. Remove this file once a zwave-js release fixes it.
// Only `fake-stick:fleet` loads it; `fake-stick` (e2e) runs without it.
const { MessageHeaders } = require('@zwave-js/serial')

/** @type {Uint8Array} */
let pending = new Uint8Array(0)

/** @type {import('@zwave-js/testing').MockControllerBehavior} */
const splitHostChunks = {
	onHostData(controller, data) {
		const buf = new Uint8Array(pending.length + data.length)
		buf.set(pending)
		buf.set(data, pending.length)

		let i = 0
		while (i < buf.length) {
			const byte = buf[i]
			if (byte !== MessageHeaders.SOF) {
				const isControl =
					byte === MessageHeaders.ACK ||
					byte === MessageHeaders.NAK ||
					byte === MessageHeaders.CAN
				// garbage is passed on as-is so the parser still fails loudly
				void controller['serialOnData'](
					isControl ? byte : buf.subarray(i, i + 1),
				)
				i++
				continue
			}
			// Same framing as SerialAPIParser: SOF + length byte + <length> bytes
			// (command, payload, checksum), so a frame is length + 2 bytes long.
			if (i + 1 >= buf.length) break
			const end = i + buf[i + 1] + 2
			if (end > buf.length) break
			void controller['serialOnData'](buf.slice(i, end))
			i = end
		}

		pending = buf.slice(i)
		return true
	},
}

/** @type {import('zwave-js/Testing').MockServerOptions['config']} */
module.exports.default = {
	controller: {
		behaviors: [splitHostChunks],
	},
}
