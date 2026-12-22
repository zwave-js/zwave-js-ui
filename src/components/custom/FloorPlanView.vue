<template>
	<div class="floor-plan-view">
		<!-- the map tools sit next to the mode switch in the Mesh page's toolbar -->
		<Teleport defer to="#mesh-toolbar">
			<v-select
				v-if="floorPlans.maps.length"
				:model-value="currentMap?.id"
				@update:model-value="selectMap"
				:items="floorPlans.maps"
				item-title="name"
				item-value="id"
				label="Map"
				density="compact"
				variant="outlined"
				hide-details
				style="max-width: 300px"
			>
				<!-- a star marks the map that opens by default -->
				<template #item="{ item, props: itemProps }">
					<v-list-item v-bind="itemProps">
						<template v-if="isDefault(item.raw)" #append>
							<v-icon
								size="small"
								color="amber"
								v-tooltip="'Opens by default'"
								>star</v-icon
							>
						</template>
					</v-list-item>
				</template>
				<template #selection="{ item }">
					<span>{{ item.raw.name }}</span>
					<v-icon
						v-if="isDefault(item.raw)"
						class="ml-1"
						size="small"
						color="amber"
						>star</v-icon
					>
				</template>
			</v-select>
			<template v-if="currentMap">
				<v-menu>
					<template #activator="{ props }">
						<v-btn
							v-bind="props"
							variant="outlined"
							append-icon="arrow_drop_down"
							>Map</v-btn
						>
					</template>
					<v-list density="compact">
						<v-list-item prepend-icon="add" @click="newMap">
							<v-list-item-title>New map</v-list-item-title>
						</v-list-item>
						<v-list-item
							prepend-icon="drive_file_rename_outline"
							@click="renameMap"
						>
							<v-list-item-title>Rename</v-list-item-title>
						</v-list-item>
						<v-list-item
							prepend-icon="fit_screen"
							@click="$refs.floorPlanMap?.fitToMap()"
						>
							<v-list-item-title
								>Fit to picture</v-list-item-title
							>
						</v-list-item>
						<v-list-item
							:prepend-icon="
								isDefaultMap ? 'star' : 'star_border'
							"
							@click="toggleDefaultMap"
						>
							<v-list-item-title>{{
								isDefaultMap
									? 'Stop opening this map by default'
									: 'Open this map by default'
							}}</v-list-item-title>
						</v-list-item>
						<v-list-item
							prepend-icon="download"
							@click="exportMaps(false)"
						>
							<v-list-item-title
								>Export current map…</v-list-item-title
							>
						</v-list-item>
						<v-list-item
							v-if="floorPlans.maps.length > 1"
							prepend-icon="checklist"
							@click="exportMaps(true)"
						>
							<v-list-item-title
								>Export selected maps…</v-list-item-title
							>
						</v-list-item>
						<!-- matching needs the home ID, like editing -->
						<v-list-item
							prepend-icon="upload"
							:disabled="!appInfo.homeHex"
							@click="importMaps"
						>
							<v-list-item-title>Import…</v-list-item-title>
						</v-list-item>
						<v-list-item
							prepend-icon="delete"
							base-color="error"
							@click="deleteMap"
						>
							<v-list-item-title>Delete map</v-list-item-title>
						</v-list-item>
					</v-list>
				</v-menu>
				<v-menu>
					<template #activator="{ props }">
						<v-btn
							v-bind="props"
							variant="outlined"
							append-icon="arrow_drop_down"
							>Background</v-btn
						>
					</template>
					<v-list density="compact">
						<v-list-item
							prepend-icon="light_mode"
							@click="uploadBackground(false)"
						>
							<v-list-item-title>{{
								background?.image
									? 'Replace light theme picture'
									: 'Add light theme picture'
							}}</v-list-item-title>
						</v-list-item>
						<v-list-item
							prepend-icon="dark_mode"
							@click="uploadBackground(true)"
						>
							<v-list-item-title>{{
								background?.darkImage
									? 'Replace dark theme picture'
									: 'Add dark theme picture'
							}}</v-list-item-title>
						</v-list-item>
						<v-list-item
							v-if="background?.image"
							prepend-icon="hide_image"
							@click="removeBackground(false)"
						>
							<v-list-item-title
								>Remove light theme picture</v-list-item-title
							>
						</v-list-item>
						<v-list-item
							v-if="background?.darkImage"
							prepend-icon="hide_image"
							@click="removeBackground(true)"
						>
							<v-list-item-title
								>Remove dark theme picture</v-list-item-title
							>
						</v-list-item>
					</v-list>
				</v-menu>
				<!-- placements are stored under the home ID: none to edit before it's known -->
				<!-- disabled, not an undefined text: that shows the button's own text -->
				<span
					v-tooltip:bottom="{
						text: 'Waiting for the controller to report its home ID',
						disabled: !!appInfo.homeHex,
					}"
				>
					<v-btn
						:variant="editing ? 'flat' : 'outlined'"
						color="primary"
						:prepend-icon="editing ? 'done' : 'edit'"
						:disabled="!appInfo.homeHex"
						@click="editing = !editing"
						>{{ editing ? 'Done' : 'Edit' }}</v-btn
					>
				</span>
			</template>
		</Teleport>

		<floor-plan-map
			v-if="currentMap"
			ref="floorPlanMap"
			:map="currentMap"
			:nodes="nodes"
			:home-hex="appInfo.homeHex"
			:dark="$vuetify.theme.current.dark"
			:editing="editing"
			@node-click="$emit('node-click', $event)"
			@place="onPlace"
			@place-many="onPlaceMany"
			@unplace="onUnplace"
			@set-nodes="onSetNodes"
			@view-change="onViewChange"
			@image-error="onImageError"
		/>
		<v-empty-state
			v-else-if="loaded"
			icon="map"
			headline="No floorplans yet"
			text="Make a map, give it a picture of your floorplan and place your nodes on it to see the mesh where it really is."
		>
			<template #actions>
				<v-btn color="primary" prepend-icon="add" @click="newMap"
					>New map</v-btn
				>
				<v-btn
					variant="outlined"
					prepend-icon="upload"
					:disabled="!appInfo.homeHex"
					@click="importMaps"
					>Import</v-btn
				>
			</template>
		</v-empty-state>
		<dialog-floor-plan-import
			v-model="showImport"
			:file="importFile"
			:content="importContent"
			@imported="onImported"
		/>
	</div>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { mapState } from 'pinia'
import useBaseStore from '../../stores/base.js'
import InstancesMixin from '../../mixins/InstancesMixin.js'
import ConfigApis from '../../apis/ConfigApis.js'
import { Settings } from '@/modules/Settings'
import { download, escapeHtml, padNumber } from '@/lib/utils.js'

const settings = new Settings(localStorage)

/** A picture's size as shown (EXIF rotation applied), without decoding all of it */
function pictureSize(file) {
	const url = URL.createObjectURL(file)
	const img = new Image()
	return new Promise((resolve, reject) => {
		img.onload = () =>
			resolve({ w: img.naturalWidth, h: img.naturalHeight })
		img.onerror = reject
		img.src = url
	}).finally(() => URL.revokeObjectURL(url))
}

export default {
	name: 'FloorPlanView',
	mixins: [InstancesMixin],
	components: {
		FloorPlanMap: defineAsyncComponent(
			() => import('@/components/custom/FloorPlanMap.vue'),
		),
		DialogFloorPlanImport: defineAsyncComponent(
			() => import('@/components/dialogs/DialogFloorPlanImport.vue'),
		),
	},
	emits: ['node-click'],
	data() {
		return {
			mapId: settings.load('meshFloorPlanMap', ''),
			floorPlans: { settings: {}, maps: [] },
			// upload limits from the server, see GET /api/floorplans
			limits: null,
			loaded: false,
			editing: false,
			showImport: false,
			importFile: null,
			importContent: null,
		}
	},
	computed: {
		...mapState(useBaseStore, ['nodes', 'appInfo']),
		/** the map picked in this browser, else the default map, else the first */
		currentMap() {
			const { maps, settings: s } = this.floorPlans
			return (
				maps.find((m) => m.id === this.mapId) ??
				maps.find((m) => m.id === s.defaultMapId) ??
				maps[0] ??
				null
			)
		},
		background() {
			return this.currentMap?.background ?? null
		},
		isDefaultMap() {
			return this.isDefault(this.currentMap)
		},
	},
	watch: {
		'currentMap.id'() {
			this.editing = false
		},
		'appInfo.homeHex'(hex) {
			if (!hex) this.editing = false
		},
	},
	created() {
		// only the newest load may update the page, see loadFloorPlans
		this.loadCount = 0
		// the write calls in flight, see floorPlanCall
		this.writes = Promise.resolve()
		// the newest node-list change, see onSetNodes
		this.nodesChange = 0
	},
	mounted() {
		this.loadFloorPlans()
	},
	methods: {
		isDefault(map) {
			return !!map && this.floorPlans.settings.defaultMapId === map.id
		},
		selectMap(id) {
			this.mapId = id
			settings.store('meshFloorPlanMap', id)
		},
		/**
		 * Reload the floorplans: on open, and after a failed write. Two can
		 * overlap, and a slow reply can arrive after a newer one: only the
		 * newest is used.
		 */
		async loadFloorPlans() {
			const count = ++this.loadCount
			try {
				const res = await ConfigApis.getFloorPlans()
				if (count !== this.loadCount) return
				if (!res.success) throw Error(res.message)
				this.floorPlans = res.data
				this.limits = res.limits
				this.loaded = true
			} catch (error) {
				if (count !== this.loadCount) return
				this.showSnackbar(
					`Couldn't load the floorplans: ${error.message}`,
					'error',
				)
			}
		},
		/**
		 * Run a floorplan API call and `apply` its reply to the local copy,
		 * so a write costs one request. Only a failure reloads everything.
		 * Calls run one at a time, so the server gets them in the order made.
		 */
		async floorPlanCall(what, call, apply) {
			const run = this.writes.then(call)
			this.writes = run.catch(() => {})
			try {
				const res = await run
				if (!res.success) throw Error(res.message)
				apply(res.data)
				return res.data
			} catch (error) {
				this.showSnackbar(`Couldn't ${what}: ${error.message}`, 'error')
				// show the stored state again, e.g. a dragged node snaps back;
				// queued too, so it can't undo a write made after this one
				const reload = this.writes.then(() => this.loadFloorPlans())
				this.writes = reload.catch(() => {})
				await reload
				return undefined
			}
		},
		/** put a map the server sent back in place of the local copy */
		putMap(map) {
			const maps = this.floorPlans.maps
			const i = maps.findIndex((m) => m.id === map.id)
			if (i < 0) maps.push(map)
			else maps.splice(i, 1, map)
		},
		/** a new copy of map `id`, so the map component redraws */
		changeMap(id, change) {
			const map = this.floorPlans.maps.find((m) => m.id === id)
			if (map) this.putMap({ ...map, ...change(map) })
		},
		async newMap() {
			const { name } = await this.app.confirm('New map', '', 'info', {
				confirmText: 'Create',
				width: 400,
				inputs: [
					{
						type: 'text',
						label: 'Name',
						key: 'name',
						required: true,
						default: 'Ground floor',
					},
				],
			})
			if (!name) return
			const map = await this.floorPlanCall(
				'create the map',
				() => ConfigApis.addFloorPlanMap({ name }),
				this.putMap,
			)
			if (map) this.selectMap(map.id)
		},
		async renameMap() {
			const map = this.currentMap
			const { name } = await this.app.confirm('Rename map', '', 'info', {
				confirmText: 'Rename',
				width: 400,
				inputs: [
					{
						type: 'text',
						label: 'Name',
						key: 'name',
						required: true,
						default: map.name,
					},
				],
			})
			if (!name || name === map.name) return
			// only the changed field: a whole map reply could undo a newer write
			await this.floorPlanCall(
				'rename the map',
				() => ConfigApis.updateFloorPlanMap(map.id, { name }),
				(saved) => this.changeMap(map.id, () => ({ name: saved.name })),
			)
		},
		toggleDefaultMap() {
			const defaultMapId = this.isDefaultMap ? null : this.currentMap.id
			return this.floorPlanCall(
				'change the default map',
				() => ConfigApis.updateFloorPlanSettings({ defaultMapId }),
				(s) => (this.floorPlans.settings = s),
			)
		},
		async deleteMap() {
			const map = this.currentMap
			const ok = await this.app.confirm(
				'Delete map',
				`Delete <b>${escapeHtml(map.name)}</b> with its node positions and background pictures?`,
				'alert',
				{ confirmText: 'Delete', width: 450 },
			)
			if (!ok) return
			await this.floorPlanCall(
				'delete the map',
				() => ConfigApis.deleteFloorPlanMap(map.id),
				() => {
					const fp = this.floorPlans
					fp.maps = fp.maps.filter((m) => m.id !== map.id)
					if (fp.settings.defaultMapId === map.id) {
						fp.settings.defaultMapId = null
					}
				},
			)
		},
		async uploadBackground(dark) {
			const map = this.currentMap
			const { file } = await this.app.confirm(
				dark ? 'Dark theme picture' : 'Light theme picture',
				`A PNG, JPEG or WebP image of your floorplan, shown while the UI is in ${dark ? 'dark' : 'light'} theme, and in the other theme too when the map has no picture for it. If its shape differs from the map's, you choose how it fits.`,
				'info',
				{
					confirmText: 'Upload',
					width: 500,
					inputs: [
						{
							type: 'file',
							label: 'Image',
							key: 'file',
							required: true,
							accept: 'image/png,image/jpeg,image/webp',
						},
					],
				},
			)
			if (!file) return
			if (this.limits && file.size > this.limits.maxImageBytes) {
				this.showSnackbar(
					`Image is larger than ${this.limits.maxImageMb} MB`,
					'error',
				)
				return
			}
			// the server reads the size from the header; this is the fallback,
			// null when the browser can't decode it (askImageFit then asks)
			const size = await pictureSize(file).catch(() => null)
			const fit = await this.askImageFit(map, size, dark)
			if (!fit) return
			// a new shape can resize the canvas and move nodes: take the whole
			// map, but not its node list, which a later toggle may have changed
			await this.floorPlanCall(
				'upload the picture',
				() =>
					ConfigApis.setFloorPlanImage(map.id, file, {
						dark,
						size,
						fit,
					}),
				(saved) =>
					this.changeMap(saved.id, (cur) => ({
						...saved,
						nodes: cur.nodes,
					})),
			)
		},
		/**
		 * How a new picture of `size` fits `map`: 'stretch', 'scale' or 'keep'
		 * (see the server's setMapImage), or null when cancelled. Only asked
		 * when its shape differs from the map's frame and something on the map
		 * (placed nodes, the other theme's picture) depends on that frame.
		 * A null `size` (the browser couldn't decode it) may differ, so it asks.
		 */
		async askImageFit(map, size, dark) {
			const bg = map.background
			const frame = bg?.imageRect ?? { w: map.widthPx, h: map.heightPx }
			const mapSize = `${Math.round(frame.w)} × ${Math.round(frame.h)}`
			const tolerance = this.limits?.stretchTolerance ?? 0
			// how far the picture's shape is from the frame's (0 = same, unknown = ask)
			const off = size
				? Math.abs(size.w / size.h / (frame.w / frame.h) - 1)
				: Infinity
			if (off <= tolerance) return 'stretch'
			const other = dark ? bg?.image : bg?.darkImage
			if (!map.placements.length && !other) return 'scale'
			const [title, said] = size
				? [
						'The picture has a different shape',
						`It's ${size.w} × ${size.h} px, the map is ${mapSize}.`,
					]
				: [
						'The picture may have a different shape',
						`The browser couldn't read its size, the map is ${mapSize}.`,
					]
			const stretchesOther = other
				? ` Using it as is also stretches the ${dark ? 'light' : 'dark'} theme picture to its shape.`
				: ''
			const { fit } = await this.app.confirm(
				title,
				said + stretchesOther,
				'info',
				{
					confirmText: 'Upload',
					width: 500,
					inputs: [
						{
							type: 'list',
							label: 'Fit',
							key: 'fit',
							default: 'stretch',
							items: [
								{
									title: "Stretch it to the map's shape",
									value: 'stretch',
								},
								{
									title: 'Use as is, nodes keep their relative spots',
									value: 'scale',
								},
								{
									title: 'Use as is, nodes keep their exact positions',
									value: 'keep',
								},
							],
						},
					],
				},
			)
			return fit ?? null
		},
		async removeBackground(dark) {
			const map = this.currentMap
			const ok = await this.app.confirm(
				'Remove picture',
				`Remove the ${dark ? 'dark' : 'light'} theme picture from this map? Node positions are kept.`,
				'alert',
				{ confirmText: 'Remove', width: 450 },
			)
			if (!ok) return
			await this.floorPlanCall(
				'remove the picture',
				() => ConfigApis.removeFloorPlanImage(map.id, { dark }),
				(saved) =>
					this.changeMap(map.id, () => ({
						background: saved.background,
					})),
			)
		},
		/** checkboxes to pick maps, with one on top that sets them all */
		exportMapInputs() {
			const maps = this.floorPlans.maps
			const key = (m) => `map-${m.id}`
			return [
				{
					type: 'checkbox',
					label: 'All maps',
					key: 'all',
					default: false,
					hint: 'Select at least one map',
					rules: [
						(_, values) =>
							maps.some((m) => values[key(m)]) ||
							'Select at least one map',
					],
					onChange: (values, checked) => {
						for (const m of maps) values[key(m)] = checked
					},
				},
				...maps.map((m) => ({
					type: 'checkbox',
					label: m.name,
					key: key(m),
					default: m.id === this.currentMap.id,
					onChange: (values, checked) => {
						values.all = maps.every((x) =>
							x.id === m.id ? checked : values[key(x)],
						)
					},
				})),
			]
		},
		/** @param select let the user pick the maps, instead of the current one */
		async exportMaps(select) {
			const current = this.currentMap
			const today = new Date()
			const pad = (n) => padNumber(n, 2)
			const fileName = `zwjsui_floorplan_${today.getFullYear()}${pad(today.getMonth() + 1)}${pad(today.getDate())}.json`
			// Chrome and Edge (on https or localhost) can ask where to save;
			// elsewhere the browser decides, a page can't see the folder
			const canPick = 'showSaveFilePicker' in window
			const where = canPick
				? 'Your browser asks where to save it.'
				: "It goes to your browser's downloads folder, or your browser asks where to save it if it's set to ask."
			const res = await this.app.confirm(
				select ? 'Export selected maps' : 'Export current map',
				`Saves ${select ? 'the maps with their pictures' : `"${escapeHtml(current.name)}" with its pictures`} and node positions, to import here or on another install. ${where}`,
				'info',
				{
					confirmText: 'Export',
					width: 450,
					inputs: [
						...(select ? this.exportMapInputs() : []),
						{
							type: 'text',
							label: 'File name',
							key: 'fileName',
							required: true,
							default: fileName,
						},
					],
				},
			)
			if (!res.fileName) return
			const name = res.fileName.endsWith('.json')
				? res.fileName
				: `${res.fileName}.json`
			// the save dialog needs the click that just happened, so it opens
			// before the export is fetched
			let handle = null
			if (canPick) {
				try {
					handle = await window.showSaveFilePicker({
						suggestedName: name,
						types: [
							{
								description: 'Floorplan file',
								accept: { 'application/json': ['.json'] },
							},
						],
					})
				} catch (error) {
					if (error.name === 'AbortError') return
					// not allowed here after all: fall back to a download
				}
			}
			try {
				const ids = select
					? this.floorPlans.maps
							.filter((m) => res[`map-${m.id}`])
							.map((m) => m.id)
					: [current.id]
				const out = await ConfigApis.exportFloorPlans(ids)
				if (!out.success) throw Error(out.message)
				const blob = new Blob([JSON.stringify(out.data)], {
					type: 'application/json',
				})
				if (handle) {
					const writable = await handle.createWritable()
					await writable.write(blob)
					await writable.close()
					this.showSnackbar(`Saved ${handle.name}`, 'success')
				} else {
					download(URL.createObjectURL(blob), name)
					this.showSnackbar(
						`Saved ${name} to your browser's downloads`,
						'success',
					)
				}
			} catch (error) {
				this.showSnackbar(`Export failed: ${error.message}`, 'error')
			}
		},
		async importMaps() {
			const { file } = await this.app.confirm(
				'Import floorplans',
				'Choose a floorplan file exported from Z-Wave JS UI. You check the node matches before anything is added.',
				'info',
				{
					confirmText: 'Next',
					width: 450,
					inputs: [
						{
							type: 'file',
							label: 'Floorplan file',
							key: 'file',
							required: true,
							accept: 'application/json,.json',
						},
					],
				},
			)
			if (!file) return
			// read here for the matching; the server checks it all on import
			try {
				const content = JSON.parse(await file.text())
				if (
					content?.format !== 'zwjsui-floorplan' ||
					!Array.isArray(content.nodes) ||
					!Array.isArray(content.maps)
				) {
					throw Error("it isn't a floorplan file")
				}
				this.importFile = file
				this.importContent = content
				this.showImport = true
			} catch (error) {
				this.showSnackbar(
					`Can't import that file: ${error instanceof SyntaxError ? "it isn't JSON" : error.message}`,
					'error',
				)
			}
		},
		async onImported({ maps, placed, skipped }) {
			await this.loadFloorPlans()
			if (maps.length) this.selectMap(maps[0].id)
			// with devices left out, the dialog lists them
			if (!skipped.length) {
				this.showSnackbar(
					`Imported ${maps.length} map${maps.length === 1 ? '' : 's'} with ${placed} node${placed === 1 ? '' : 's'} placed`,
					'success',
				)
			}
		},
		/** the map reports each picture that won't load once */
		onImageError() {
			this.showSnackbar(
				"This map's background picture couldn't be loaded. Reload the page, and if it's still missing, upload it again from the Background menu.",
				'error',
			)
		},
		onPlace(placement) {
			return this.onPlaceMany([placement], 'place the node')
		},
		/** the server replies with the placements as stored (clamped) */
		onPlaceMany(placements, what = 'place the nodes') {
			const id = this.currentMap.id
			return this.floorPlanCall(
				what,
				() => ConfigApis.setFloorPlanPlacements(id, placements),
				(stored) =>
					this.changeMap(id, (map) => {
						const byKey = new Map(
							stored.map((p) => [p.deviceKey, p]),
						)
						const kept = map.placements.filter(
							(p) => !byKey.has(p.deviceKey),
						)
						return { placements: [...kept, ...stored] }
					}),
			)
		},
		onUnplace(deviceKey) {
			const id = this.currentMap.id
			return this.floorPlanCall(
				'remove the node',
				() => ConfigApis.removeFloorPlanPlacement(id, deviceKey),
				() =>
					this.changeMap(id, (map) => ({
						placements: map.placements.filter(
							(p) => p.deviceKey !== deviceKey,
						),
					})),
			)
		},
		onSetNodes(nodes) {
			const id = this.currentMap.id
			// shown at once, so a second toggle before the reply builds on this
			// one; only the newest change's reply is applied, an older one would
			// undo the toggles made after it
			this.changeMap(id, () => ({ nodes }))
			const change = ++this.nodesChange
			return this.floorPlanCall(
				'change the node list',
				() => ConfigApis.updateFloorPlanMap(id, { nodes }),
				(saved) => {
					if (change === this.nodesChange) {
						this.changeMap(id, () => ({ nodes: saved.nodes }))
					}
				},
			)
		},
		/**
		 * The view is saved while editing. The map already shows it, so it's
		 * stored in place without a new map copy, which would redraw.
		 */
		onViewChange(view) {
			const id = this.currentMap.id
			return this.floorPlanCall(
				"save the map's view",
				() => ConfigApis.updateFloorPlanMap(id, { view }),
				(saved) => {
					// by id: another reply may have replaced the map meanwhile
					const map = this.floorPlans.maps.find((m) => m.id === id)
					if (map) map.view = saved.view
				},
			)
		},
	},
}
</script>

<style scoped>
.floor-plan-view {
	height: 100%;
}
</style>
