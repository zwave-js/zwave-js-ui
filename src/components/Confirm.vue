<template>
	<v-dialog
		v-model="show"
		:max-width="options.width"
		:style="{ zIndex: options.zIndex }"
		@keydown.esc="cancel"
		:persistent="options.persistent"
	>
		<v-card>
			<v-toolbar
				class="sticky-title"
				:color="options.color"
				density="compact"
				flat
			>
				<v-toolbar-title
					class="text-white"
					style="margin-inline-start: 16px"
					>{{ title }}</v-toolbar-title
				>
			</v-toolbar>
			<v-card-text
				v-show="!!message"
				v-html="message"
				class="px-4 pt-4"
			></v-card-text>
			<v-card-text v-if="options.inputs" class="px-4">
				<v-container grid-list-md class="pa-0">
					<v-form
						v-model="valid"
						ref="form"
						:id="id"
						validate-on="lazy"
						@submit.prevent="agree"
					>
						<v-row>
							<v-col
								v-for="(input, index) in inputs"
								:key="index"
								:cols="input.cols || 12"
							>
								<v-text-field
									v-if="input.type === 'text'"
									v-model.trim="values[input.key]"
									:label="input.label"
									:hint="input.hint"
									:rules="inputProps[input.key].rules"
									:required="input.required"
									:min="input.min"
									:disabled="input.disabled"
									:persistent-hint="!!input.hint"
									:max="input.max"
								></v-text-field>
								<v-text-field
									v-if="input.type === 'number'"
									v-model.number="values[input.key]"
									:label="input.label"
									:hint="input.hint"
									:rules="inputProps[input.key].rules"
									type="number"
									:persistent-hint="!!input.hint"
									:required="input.required"
									:min="input.min"
									:max="input.max"
									:disabled="input.disabled"
								></v-text-field>
								<v-switch
									v-if="input.type === 'boolean'"
									v-model="values[input.key]"
									:rules="inputProps[input.key].rules"
									:label="input.label"
									:hint="input.hint"
									:persistent-hint="!!input.hint"
									:required="input.required"
									:disabled="input.disabled"
								></v-switch>
								<v-checkbox
									v-if="input.type === 'checkbox'"
									v-model="values[input.key]"
									:rules="inputProps[input.key].rules"
									:label="input.label"
									@update:model-value="
										inputProps[input.key].onChange($event)
									"
									:hint="input.hint"
									:hide-details="!input.hint"
									:persistent-hint="!!input.hint"
									:required="input.required"
									:disabled="input.disabled"
								></v-checkbox>
								<v-select
									:menu-props="menuProps"
									v-if="
										input.type === 'list' &&
										!input.allowManualEntry &&
										!input.autocomplete
									"
									v-model="values[input.key]"
									:item-title="input.itemText || 'title'"
									:item-value="input.itemValue || 'value'"
									:items="input.items"
									:rules="inputProps[input.key].rules"
									:label="input.label"
									@update:model-value="
										inputProps[input.key].onChange($event)
									"
									:persistent-hint="!!input.hint"
									:multiple="!!input.multiple"
									:hint="input.hint"
									:required="input.required"
									:disabled="input.disabled"
								></v-select>
								<v-autocomplete
									v-if="
										input.type === 'list' &&
										!input.allowManualEntry &&
										input.autocomplete
									"
									:menu-props="menuProps"
									v-model="values[input.key]"
									:item-title="input.itemText || 'title'"
									:item-value="input.itemValue || 'value'"
									:items="input.items"
									:rules="inputProps[input.key].rules"
									:label="input.label"
									@update:model-value="
										inputProps[input.key].onChange($event)
									"
									:persistent-hint="!!input.hint"
									:multiple="!!input.multiple"
									:hint="input.hint"
									:required="input.required"
									:disabled="input.disabled"
								></v-autocomplete>
								<v-combobox
									v-if="
										input.type === 'list' &&
										input.allowManualEntry
									"
									:menu-props="menuProps"
									v-model="values[input.key]"
									:item-title="input.itemText || 'title'"
									:item-value="input.itemValue || 'value'"
									chips
									:items="input.items"
									:rules="inputProps[input.key].rules"
									:label="input.label"
									:multiple="!!input.multiple"
									:persistent-hint="!!input.hint"
									:hint="input.hint"
									:return-object="false"
									:required="input.required"
									:disabled="input.disabled"
								>
								</v-combobox>
								<list-input
									v-if="input.type === 'array' && input.list"
									:menu-props="menuProps"
									v-model="values[input.key]"
									:rules="inputProps[input.key].rules"
									:input="input"
								></list-input>
								<v-file-input
									v-if="input.type === 'file'"
									v-model.trim="values[input.key]"
									:label="input.label"
									:hint="input.hint"
									:rules="inputProps[input.key].rules"
									:required="input.required"
									:persistent-hint="!!input.hint"
									:accept="input.accept"
									chips
									show-size
									:multiple="input.multiple"
									truncate-length="15"
								></v-file-input>
								<v-container v-if="input.type === 'code'">
									<p v-html="input.hint"></p>
									<prism-editor
										class="mono"
										:line-numbers="true"
										v-model="values[input.key]"
										language="js"
										:highlight="highlighter"
										:disabled="input.disabled"
									></prism-editor>
								</v-container>
								<v-container v-if="input.type === 'button'">
									<v-btn
										@click="
											inputProps[input.key].onChange()
										"
										:color="input.color"
										:variant="
											input.outlined
												? 'outlined'
												: undefined
										"
										:prepend-icon="input.icon"
									>
										{{ input.label }}</v-btn
									>
								</v-container>
							</v-col>
						</v-row>
					</v-form>
				</v-container>
			</v-card-text>
			<v-card-text v-else-if="options.qrScan" class="pa-4">
				<!-- QR-Code  -->
				<qr-reader
					v-if="dialog"
					@result="onDetect"
					:rules="[validQR]"
				></qr-reader>
			</v-card-text>
			<v-card-actions class="sticky-actions pt-0 px-4">
				<v-spacer></v-spacer>
				<v-btn
					v-if="!options.qrScan"
					@click="agree"
					variant="text"
					:color="options.color"
					>{{ options.confirmText }}</v-btn
				>
				<v-btn
					v-if="options.cancelText && !options.noCancel"
					@keydown.esc="cancel"
					@click="cancel"
					variant="text"
					>{{ options.cancelText }}</v-btn
				>
			</v-card-actions>
		</v-card>
	</v-dialog>
</template>

<script>
import { tryParseDSKFromQRCodeString } from '@zwave-js/core'
import 'vue-prism-editor/dist/prismeditor.min.css' // import the styles somewhere

// import highlighting library (you can use any library you want just return html string)
import { highlight, languages } from 'prismjs/components/prism-core'
import 'prismjs/components/prism-clike'
import 'prismjs/components/prism-javascript'
import 'prismjs/themes/prism-tomorrow.css'
import { wrapFunc, noop, isValidQRCodeString } from '../lib/utils'
import { defineAsyncComponent } from 'vue'
import { nextTick } from 'vue'

export default {
	components: {
		PrismEditor: defineAsyncComponent(() =>
			import('vue-prism-editor').then((m) => m.PrismEditor),
		),
		QrReader: defineAsyncComponent(() => import('./custom/QrReader.vue')),
		ListInput: defineAsyncComponent(() => import('./custom/ListInput.vue')),
	},
	data: () => ({
		id: `confirm-form-${Math.random().toString(36).substring(2, 9)}`,
		dialog: false,
		resolve: null,
		reject: null,
		valid: true,
		message: null,
		values: {},
		title: null,
		options: null,
		inputProps: null,
		defaultOptions: {
			color: 'primary',
			width: 290,
			zIndex: 2500,
			confirmText: 'Yes',
			cancelText: 'Cancel',
			persistent: false,
			qrScan: false,
			noCancel: false,
		},
	}),
	computed: {
		show: {
			get() {
				return this.dialog
			},
			set(value) {
				this.dialog = value
				if (value === false) {
					this.cancel()
				}
			},
		},
		menuProps() {
			return { attach: `#${this.id}` }
		},
		inputs() {
			const values = this.options.values || {}
			const inputs = this.options.inputs || []

			for (const input of inputs) {
				const inited = !!this.inputProps[input.key]
				const inputProp = this.inputProps[input.key] ?? {
					show: false,
					onChange: noop,
					rules: [],
				}

				this.inputProps = {
					...this.inputProps,
					[input.key]: inputProp,
				}

				// this must be re-evaluated every time `this.values` changes
				if (typeof input.show === 'function') {
					inputProp.show = input.show(this.values)
				} else {
					inputProp.show = true
				}

				if (!inited) {
					if (input.default !== undefined) {
						this.values[input.key] =
							values[input.key] ?? input.default
					}

					if (input.rules) {
						inputProp.rules = input.rules.map((r) =>
							wrapFunc(r, this.values),
						)
					}

					if (
						input.onChange &&
						typeof input.onChange === 'function'
					) {
						inputProp.onChange = input.onChange.bind(
							this,
							this.values,
						)
					}
				}
			}

			return (
				inputs?.filter(
					(input) => !input.hidden && this.inputProps[input.key].show,
				) ?? []
			)
		},
	},
	methods: {
		noop,
		paintBoundingBox(detectedCodes, ctx) {
			for (const detectedCode of detectedCodes) {
				const {
					boundingBox: { x, y, width, height },
				} = detectedCode

				ctx.lineWidth = 2
				ctx.strokeStyle = '#007bff'
				ctx.strokeRect(x, y, width, height)
			}
		},
		validQR(value) {
			if (this.options.tryParseDsk) {
				const dsk = tryParseDSKFromQRCodeString(value)
				if (dsk) {
					return true
				}
			}

			return (
				isValidQRCodeString(value) ||
				'Not valid. Must be 52 digits long and starts with "90"'
			)
		},
		async onDetect(qrString) {
			this.dialog = false
			await nextTick()
			this.resolve(qrString)
			this.reset()
		},
		highlighter(code) {
			return highlight(code, languages.js) // returns html
		},
		open(title, message, options) {
			if (this.closeTimeout) {
				clearTimeout(this.closeTimeout)
				this.closeTimeout = null
				this.reset()
			}

			this.dialog = true
			this.title = title
			this.message = message
			this.inputProps = {}

			Object.assign(this.options, options)

			return new Promise((resolve, reject) => {
				this.resolve = this.beforeClose(resolve)
				this.reject = this.beforeClose(reject)
			})
		},
		/** Util function to prevent changing options while dialog is still shown */
		beforeClose(fn) {
			return (...args) => {
				fn(...args)
				this.closeTimeout = setTimeout(() => {
					this.reset()
					this.closeTimeout = null
				}, 500)
			}
		},
		async agree() {
			if (this.options.inputs) {
				const result = await this.$refs.form.validate()
				if (result.valid) {
					this.dialog = false
					this.resolve(this.values)
				}
			} else {
				this.dialog = false
				this.resolve(true)
			}
		},
		cancel() {
			this.dialog = false
			this.resolve(this.options.inputs ? {} : false)
		},
		reset() {
			this.options = Object.assign({}, this.defaultOptions)
			this.values = {}
			this.inputProps = {}
		},
	},
	created() {
		this.reset()
	},
}
</script>

<style scoped>
.v-card :deep(.sticky-title) {
	position: sticky;
	top: 0;
	z-index: 3;
	background-color: inherit;
}

.v-card :deep(.sticky-actions) {
	position: sticky;
	z-index: 3;
	bottom: 0;
	background-color: inherit;
}

/* Vuetify 3 global reset (`* { padding: 0; margin: 0 }`) strips default
   browser spacing from HTML elements rendered via v-html in the message slot.
   Restore sensible defaults for common block-level elements. */
.v-card-text :deep(ul),
.v-card-text :deep(ol) {
	padding-inline-start: 24px;
}

.v-card-text :deep(h1),
.v-card-text :deep(h2),
.v-card-text :deep(h3),
.v-card-text :deep(h4),
.v-card-text :deep(h5),
.v-card-text :deep(h6),
.v-card-text :deep(p) {
	margin-block: 0.5em;
}
</style>
