<template>
	<v-app>
		<!-- Skip to main content link for keyboard accessibility -->
		<a href="#main-content" class="skip-link">Skip to main content</a>
		<div
			v-if="$route.meta.requiresAuth && auth !== undefined && !hideTopbar"
		>
			<v-navigation-drawer
				v-if="!navTabs || $vuetify.display.smAndDown"
				:rail="mini"
				v-model="drawer"
			>
				<v-list nav>
					<div class="d-flex align-center">
						<v-list-item
							:class="mini && 'px-0'"
							:title="'Z-Wave JS UI'"
						>
							<template #prepend>
								<Logo size="40" />
							</template>
						</v-list-item>
					</div>
				</v-list>
				<v-divider></v-divider>
				<v-list nav>
					<v-list-item
						v-for="item in pages"
						:key="item.title"
						:to="item.path === '#' ? '' : item.path"
						:color="item.path === $route.path ? 'primary' : ''"
					>
						<template #prepend>
							<v-badge
								color="error"
								:model-value="!!item.badge"
								:content="item.badge"
								dot
							>
								<v-icon>{{ item.icon }}</v-icon>
							</v-badge>
						</template>

						<v-list-item-title
							class="text-subtitle-2 font-weight-bold"
							>{{ item.title }}</v-list-item-title
						>
					</v-list-item>
				</v-list>
			</v-navigation-drawer>

			<v-app-bar>
				<template v-if="!navTabs || $vuetify.display.smAndDown">
					<v-app-bar-nav-icon @click.stop="toggleDrawer" />
					<v-toolbar-title v-if="$vuetify.display.smAndUp">
						{{ title }}
					</v-toolbar-title>
				</template>
				<template v-else>
					<v-tabs show-arrows>
						<v-tab
							v-for="item in pages"
							:key="item.title"
							:to="item.path === '#' ? '' : item.path"
							class="smaller-min-width-tabs"
						>
							<v-icon
								:start="
									item.path === $route.path || showTabLabels
								"
								:size="
									item.path === $route.path
										? 'small'
										: undefined
								"
							>
								{{ item.icon }}
							</v-icon>
							<span
								v-if="
									item.path === $route.path || showTabLabels
								"
								class="text-subtitle-2"
							>
								{{ item.title }}
							</span>
						</v-tab>
					</v-tabs>
				</template>

				<v-spacer></v-spacer>

				<!-- Controller status -->
				<v-tooltip
					v-if="zwave.enabled && appInfo.controllerStatus"
					location="bottom"
				>
					<template #activator="{ props }">
						<div
							v-bind="props"
							:style="{
								background: appInfo.controllerStatus.error
									? 'rgb(244, 67, 54)'
									: '',
							}"
							class="px-1 controller-status text-truncate"
						>
							{{ appInfo.controllerStatus.status }}
						</div>
					</template>
					<div>
						{{ appInfo.controllerStatus.status }}
						<br />
						{{
							appInfo.controllerStatus.error
								? 'Error: ' + appInfo.controllerStatus.error
								: ''
						}}
					</div>
				</v-tooltip>

				<!-- Inlcusion state -->
				<v-icon
					v-if="zwave.enabled && inclusionState"
					class="ml-3"
					style="cursor: default"
					:color="inclusionState.color"
					v-tooltip:bottom="inclusionState.message"
				>
					{{ inclusionState.icon }}
				</v-icon>

				<!-- Websocket status -->
				<v-icon
					class="mr-3 ml-3"
					style="cursor: default"
					:color="statusColor || 'warning'"
					v-tooltip:bottom="status"
				>
					swap_horizontal_circle
				</v-icon>

				<!-- Info panel -->
				<v-tooltip z-index="9999" location="bottom" open-on-click>
					<template #activator="{ props }">
						<v-icon
							class="mr-3"
							style="cursor: default"
							color="primary"
							v-bind="props"
							@click="copyVersion"
							>info</v-icon
						>
					</template>
					<div class="info-box">
						<div>
							<small>Z-Wave JS UI</small>
							<strong>{{ appInfo.appVersion }}</strong>
						</div>
						<div>
							<small>Z-Wave JS</small>
							<strong>{{ appInfo.zwaveVersion }}</strong>
						</div>
						<div>
							<small>Home ID</small>
							<strong>{{ appInfo.homeid }}</strong>
						</div>
						<div>
							<small>Home Hex</small>
							<strong>{{ appInfo.homeHex }}</strong>
						</div>
					</div>
				</v-tooltip>

				<!-- Update badge -->
				<v-badge
					class="mr-3"
					:content="updateAvailable"
					:model-value="!!updateAvailable"
					v-tooltip:bottom="`Check Updates`"
					color="error"
				>
					<v-btn
						icon="history"
						color="primary"
						density="compact"
						aria-label="Check for updates"
						@click="showUpdateDialog"
					>
					</v-btn>
				</v-badge>

				<!-- Topbar collapsable menu items -->
				<!-- Show more button on smaller screens -->
				<v-menu v-if="$vuetify.display.xs" location="bottom left">
					<template #activator="{ props }">
						<v-btn
							size="small"
							v-bind="props"
							icon
							aria-label="More options"
						>
							<v-icon size="large">more_vert</v-icon>
						</v-btn>
					</template>

					<v-list>
						<v-list-item
							v-for="(item, i) in menuItems"
							:key="i"
							@click="item.func"
							:title="item.tooltip"
							:prepend-icon="item.icon"
							:color="item.color || 'primary'"
						>
						</v-list-item>
					</v-list>
				</v-menu>

				<!-- Menu items -->
				<span v-else class="text-no-wrap">
					<v-menu
						v-for="item in menuItems"
						:key="item.text"
						location="bottom left"
					>
						<template #activator="{ props }">
							<v-btn
								density="compact"
								class="mr-2"
								v-bind="props"
								v-tooltip:bottom="item.tooltip"
								:icon="item.icon"
								:color="item.color || 'primary'"
								@click="item.func"
							>
							</v-btn>
						</template>

						<v-list v-if="item.menu">
							<v-list-item
								v-for="(menu, i) in item.menu"
								:key="i"
								@click="menu.func"
								:title="menu.tooltip"
							>
							</v-list-item>
						</v-list>
					</v-menu>
				</span>
			</v-app-bar>
		</div>
		<main id="main-content" style="height: 100%">
			<v-main style="height: 100%">
				<template v-if="auth !== undefined">
					<router-view v-if="inited || !skeletons" :socket="socket" />
					<!-- put some skeleton loaders while fetching settings -->
					<v-container v-else>
						<v-skeleton-loader
							v-for="(s, i) in skeletons"
							:key="`skeleton-${i}`"
							:type="s"
							:loading="true"
						></v-skeleton-loader>
					</v-container>
				</template>
				<!-- Show loading splash screen while checking for auth -->
				<v-row
					style="height: 100%"
					align="center"
					justify="center"
					v-else
				>
					<v-col align="center">
						<div class="text-h2 ma-5">
							{{ error ? error : 'Loading...' }}
						</div>
						<v-progress-circular
							v-if="!error"
							size="200"
							indeterminate
						></v-progress-circular>
						<v-btn variant="text" @click="checkAuth" v-else
							>Retry <v-icon end>refresh</v-icon></v-btn
						>
					</v-col>
				</v-row>
				<v-footer
					v-if="$route.path !== '/store'"
					class="text-center"
					style="
						position: fixed;
						bottom: 0;
						left: 0;
						right: 0;
						z-index: 1000;
					"
				>
					<v-col
						class="d-flex pa-0 justify-center text-caption"
						:style="{
							fontSize: $vuetify.display.xs
								? '0.7rem !important'
								: '',
						}"
					>
						Made with &#10084;&#65039; by
						<strong class="ml-1 mr-2">Daniel Lando</strong>-
						Enjoying it?&nbsp;
						<a
							target="_blank"
							href="https://github.com/sponsors/robertsLando"
							>Support me &#128591;</a
						>
					</v-col>
				</v-footer>
			</v-main>
		</main>

		<PasswordDialog
			@updatePassword="updatePassword()"
			@close="closePasswordDialog()"
			v-model="dialog_password"
			:password="password"
		/>

		<Confirm ref="confirm"></Confirm>
		<!-- Used for node added only -->
		<Confirm ref="confirm2"></Confirm>

		<LoaderDialog
			v-model="dialogLoader"
			:progress="loaderProgress"
			:title="loaderTitle"
			:text="loaderText"
			:indeterminate="loaderIndeterminate"
		></LoaderDialog>

		<VSonner position="top-right" :duration="5000" />

		<DialogNodesManager
			@open="nodesManagerDialog = true"
			@close="nodesManagerDialog = false"
			:socket="socket"
			ref="nodesManager"
		/>

		<DialogFirmwareUpdate
			v-model="firmwareUpdateDialog"
			:node="firmwareUpdateNode"
			:socket="socket"
		/>
	</v-app>
</template>

<style>
.controller-status {
	color: #555;
	background: #e0e0e0;
	border-radius: 4px;
	padding: 0.3rem 0;
	font-size: 0.8rem;
	min-width: 150px;
	max-width: 500px;
	text-align: center;
}
.info-box > div {
	display: flex;
	justify-content: space-between;
}
.info-box > div > strong {
	padding-left: 1.2rem;
}
/* Fix Vuetify code style after update to 2.4.0 */
code {
	color: #c62828 !important;
	font-weight: 700 !important;
}
</style>

<script>
// https://github.com/socketio/socket.io-client/blob/master/docs/API.md
import io from 'socket.io-client'
import 'vuetify-sonner/style.css'
import { toast, VSonner } from 'vuetify-sonner'

import ConfigApis from '@/apis/ConfigApis'
import Confirm from '@/components/Confirm.vue'
import PasswordDialog from '@/components/dialogs/Password.vue'
import LoaderDialog from '@/components/dialogs/DialogLoader.vue'

import { Routes } from '@/router'

import { mapActions, mapState, mapWritableState } from 'pinia'
import useBaseStore from './stores/base.js'
import { manager, instances } from './lib/instanceManager'
import logger from './lib/logger'

import {
	socketEvents,
	inboundEvents as socketActions,
	SOCKET_AUTH_ERROR,
} from '@server/lib/SocketEvents'
import { getEnumMemberName } from '@zwave-js/shared'
import { FirmwareUpdateStatus } from '@zwave-js/cc'
import { SecurityBootstrapFailure, InclusionState } from 'zwave-js'
import DialogNodesManager from '@/components/dialogs/DialogNodesManager.vue'
import DialogFirmwareUpdate from '@/components/dialogs/DialogFirmwareUpdate.vue'
import { uuid } from './lib/utils'
import InstancesMixin from './mixins/InstancesMixin.js'
import Logo from '@/components/Logo.vue'

let socketQueue = []
/** Bumped by each node reload, and by stopping them: older runs give up */
let nodesReloadRun = 0
let nodesRetryTimer
/** Controller status events received, to tell if one beat the node list meta */
let controllerEvents = 0

const log = logger.get('App')

/** Channels whose events change nodes, joined before the node list loads */
const NODE_STATE_CHANNELS = ['controller', 'nodes', 'values', 'statistics']
/** How long to wait for the node channels subscription, in ms */
const NODES_SUBSCRIBE_TIMEOUT_MS = 10000
/** Longest wait between two retries of a failed node list load, in ms */
const NODES_RETRY_MAX_MS = 30000
/** First wait before retrying a failed node list load, doubled each time, in ms */
const NODES_RETRY_BASE_MS = 1000
/** Error code of a request that failed authentication */
const AUTH_FAILED_CODE = 3
/** How long to wait for node detail, in ms */
const NODE_DETAIL_TIMEOUT_MS = 30000

export default {
	components: {
		PasswordDialog,
		LoaderDialog,
		Confirm,
		DialogNodesManager,
		DialogFirmwareUpdate,
		VSonner,
		Logo,
	},
	mixins: [InstancesMixin],
	name: 'app',
	computed: {
		...mapState(useBaseStore, [
			'user',
			'auth',
			'appInfo',
			'controllerNode',
			'zniffer',
			'zwave',
			'znifferState',
			'inited',
			'nodes',
			'isSettingManagedExternally',
		]),
		...mapState(useBaseStore, {
			darkMode: (store) => store.uiState.darkMode,
			navTabs: (store) => store.ui.navTabs,
			showTabLabels: (store) => store.ui.showTabLabels,
		}),
		...mapWritableState(useBaseStore, ['debugCaptureActive']),
		menuItems() {
			const items = [
				{
					icon: 'troubleshoot',
					color: this.debugCaptureActive ? 'error' : 'primary',
					func: this.debugCaptureActive
						? this.finishDebugCapture
						: this.startDebugCapture,
					tooltip: this.debugCaptureActive
						? 'Finish Debug Capture'
						: 'Start Debug Capture',
				},
				{
					icon: 'lock',
					authOnly: true,
					func: this.showPasswordDialog,
					tooltip: 'Password',
				},
				{
					icon: 'refresh',
					func: this.restart,
					tooltip: 'Restart',
				},
				{
					icon: 'logout',
					authOnly: true,
					func: this.logout,
					tooltip: 'Logout',
				},
			]

			return items.filter((item) => {
				if (item.authOnly) {
					return this.auth
				}
				return true
			})
		},
		skeletons() {
			// return the skeletons array based on actual route
			const route = this.$route.path

			switch (route) {
				case Routes.controlPanel:
					return ['actions', 'table']
				case Routes.settings:
					return ['list-item-two-line@10']
				case Routes.store:
					return ['list-item-two-line@10', 'divider']
				case Routes.mesh:
					return ['list-item-two-line, image']
				case Routes.zniffer:
				case Routes.debug:
				case Routes.scenes:
				case Routes.smartStart:
					return ['table']
				default:
					return null
			}
		},
		pages() {
			const pages = [
				{ icon: 'settings', title: 'Settings', path: Routes.settings },
				{ icon: 'bug_report', title: 'Debug', path: Routes.debug },
				{ icon: 'folder', title: 'Store', path: Routes.store },
			]

			if (this.zwave?.enabled) {
				pages.unshift(
					{
						icon: 'widgets',
						title: 'Control Panel',
						path: Routes.controlPanel,
					},
					{
						icon: 'qr_code_scanner',
						title: 'Smart Start',
						path: Routes.smartStart,
					},
				)

				pages.splice(3, 0, {
					icon: 'movie_filter',
					title: 'Scenes',
					path: Routes.scenes,
				})

				pages.splice(4, 0, {
					icon: 'group_work',
					title: 'Groups',
					path: Routes.groups,
				})

				pages.splice(5, 0, {
					icon: 'content_copy',
					title: 'Templates',
					path: Routes.configurationTemplates,
				})

				pages.push({
					icon: 'share',
					title: 'Network graph',
					path: Routes.mesh,
				})
			}

			if (this.zniffer?.enabled) {
				pages.push({
					icon: 'preview',
					title: 'Zniffer',
					path: Routes.zniffer,
					badge: this.znifferState?.started ? 1 : 0,
				})
			}

			for (const p of pages) {
				if (p.badge === undefined) {
					p.badge = 0
				}
			}

			return pages
		},
		updateAvailable() {
			return this.appInfo.newConfigVersion ? 1 : 0
		},
		inclusionState() {
			const state = this.appInfo.controllerStatus?.inclusionState

			const toReturn = {
				icon: 'help',
				color: 'grey',
				message: 'Unknown state',
			}

			switch (state) {
				case InclusionState.Idle:
					toReturn.message = 'Controller is idle'
					toReturn.icon = 'notifications_paused'
					toReturn.color = 'grey'
					break
				case InclusionState.Including:
					toReturn.message = 'Inclusion is active'
					toReturn.icon = 'all_inclusive'
					toReturn.color = 'purple'
					break
				case InclusionState.Excluding:
					toReturn.message = 'Exclusion is active'
					toReturn.icon = 'cancel'
					toReturn.color = 'error'
					break
				case InclusionState.Busy:
					toReturn.message =
						'Waiting for inclusion/exclusion to complete...'
					toReturn.icon = 'hourglass_bottom'
					toReturn.color = 'warning'
					break
				case InclusionState.SmartStart:
					toReturn.message = 'SmartStart inclusion is active'
					toReturn.icon = 'auto_fix_normal'
					toReturn.color = 'primary'
					break
			}

			return toReturn
		},
		currentTheme() {
			const { global } = this.$vuetify.theme
			return global.current.colors
		},
	},
	watch: {
		$route(value) {
			this.title = value.name || ''
			this.startSocket()
		},
		darkMode(val) {
			this.$vuetify.theme.change(val ? 'dark' : 'light')
		},
		pages() {
			// this.verifyRoute()
		},
	},
	data() {
		return {
			socket: null,
			error: false,
			dialog_password: false,
			dialogLoader: false,
			loaderTitle: '',
			loaderText: '',
			loaderProgress: -1,
			loaderIndeterminate: false,
			password: {},
			nodesManagerDialog: false,
			firmwareUpdateDialog: false,
			firmwareUpdateNode: null,
			status: '',
			statusColor: '',
			drawer: false,
			mini: false,
			topbar: [],
			hideTopbar: false,
			title: '',
		}
	},
	methods: {
		async startDebugCapture() {
			const result = await this.confirm(
				'Start Debug Capture',
				'<p>This wizard will help you collect a complete debug package.</p>' +
					'<ul>' +
					'<li>After starting, reproduce the issue you want to debug</li>' +
					"<li>Click the debug indicator in the top bar when you're done</li>" +
					'</ul>',
				'info',
				{
					confirmText: 'Start Capture',
					cancelText: 'Cancel',
					width: 500,
					inputs: [
						{
							type: 'checkbox',
							key: 'restartDriver',
							label: 'Restart driver to capture startup logs',
							hint: 'Enable this to capture logs from the driver startup process',
							default: false,
						},
					],
				},
			)

			if (Object.keys(result).length === 0) {
				return
			}

			try {
				// Start debug capture with optional driver restart
				const restartDriver = result.restartDriver || false
				await ConfigApis.startDebugCapture(restartDriver)

				this.showSnackbar('Debug capture started.', 'success')

				// Update store state
				this.debugCaptureActive = true

				// Don't show redundant toast - user just saw instructions in dialog
			} catch (error) {
				this.showSnackbar(
					`Failed to start debug capture: ${error.message}`,
				)
			}
		},
		async finishDebugCapture() {
			// Get nodes for selection
			const nodes = this.nodes.filter(
				(n) => n.id !== this.controllerNode?.id,
			)

			// Show finish dialog with device selection using confirm
			const result = await this.confirm(
				'Finish Debug Capture',
				'Select which devices to include detailed debug info for (optional):',
				'success',
				{
					confirmText: 'Download',
					cancelText: 'Cancel',
					width: 600,
					inputs: [
						{
							type: 'list',
							key: 'nodeIds',
							label: 'Devices',
							multiple: true,
							chips: true,
							autocomplete: true,
							items: nodes.map((node) => ({
								title: `Node ${node.id}${node.manufacturer ? ` - ${node.manufacturer}` : ''}${node.productLabel || node.productDescription || node.product ? ` ${node.productLabel || node.productDescription || node.product}` : ''}${node.name && node.name !== `Node ${node.id}` ? ` (${node.name})` : ''}`,
								value: node.id,
							})),
							default: [],
						},
					],
				},
			)

			// Check if user cancelled
			if (Object.keys(result).length === 0) {
				// User cancelled - ask if they want to cancel the whole capture
				const cancelCapture = await this.confirm(
					'Cancel Debug Capture?',
					'Do you want to cancel the debug capture session? This will discard all captured logs.',
					'warning',
					{
						confirmText: 'Yes, Cancel',
						cancelText: 'No, Go Back',
					},
				)

				if (cancelCapture) {
					try {
						await ConfigApis.cancelDebugCapture()
						this.debugCaptureActive = false
						this.showSnackbar('Debug capture cancelled')
					} catch (error) {
						this.showSnackbar(
							`Failed to cancel debug capture: ${error.message}`,
						)
					}
				}
				return
			}

			// Download debug package
			const nodeIds = result.nodeIds || []

			try {
				// Stop capture and get download URL
				const promise = ConfigApis.stopDebugCapture(nodeIds)

				await this.showLoadingSnack(promise, {
					loading: 'Generating debug package, please wait...',
				})

				this.showSnackbar(
					'Debug package generated and download started.',
					'success',
				)
				// Update store state
				this.debugCaptureActive = false
			} catch (error) {
				this.showSnackbar(
					`Failed to generate debug package: ${error.message}`,
					'error',
				)
				// a failed stop usually ends the session on the server too
				ConfigApis.getDebugStatus()
					.then((status) => {
						if (status.success)
							this.debugCaptureActive = status.active
					})
					.catch(() => {})
			}
		},
		verifyRoute() {
			// ensure the actual route is available in pages otherwise redirect to the first one
			if (
				this.$route.meta.requiresAuth &&
				this.pages.findIndex((p) => p.path === this.$route.path) === -1
			) {
				const preferred = ['control-panel', 'zniffer', 'settings']

				const allowed = this.pages.filter((p) =>
					preferred.includes(p.path),
				)

				const path = allowed.length ? allowed[0].path : undefined

				if (path) {
					this.$router.replace(path)
				} else {
					this.$router.replace(this.pages[0].path)
				}
			}
		},
		showNodesManager(stepOrStepsValues) {
			// used in ControlPanel.vue
			this.$refs.nodesManager.show(stepOrStepsValues)
		},
		onGrantSecurityClasses(requested) {
			if (this.nodesManagerDialog) {
				return
			}
			this.showNodesManager('')
			this.$refs.nodesManager.onGrantSecurityCC(requested)
		},
		onOTWFirmwareUpdate(data) {
			const { progress, result } = data
			if (progress) {
				if (!this.dialogLoader) {
					this.dialogLoader = true
				}
				this.loaderTitle = ''
				this.loaderText = 'Updating controller firmware, please wait...'
				this.loaderProgress = progress.progress
				this.loaderIndeterminate = this.loaderProgress === 0
			} else if (result) {
				this.dialogLoader = true // always open it to show the result, in case no progress is done it would be closed
				this.loaderProgress = -1
				this.loaderTitle = ''

				this.loaderText = `<span style="white-space: break-spaces;" class="text-${
					result.success ? 'success' : 'error'
				}">Controller firmware update finished ${
					result.success
						? 'successfully 🎉. It may take a few seconds for the stick to restart.'
						: 'with error ❌'
				}.\n Status: ${result.status}</span>`
			}
		},
		...mapActions(useBaseStore, [
			'init',
			'loadNodes',
			'cancelNodesLoad',
			'applyNodeEvent',
			'setNodeDetailRequester',
			'setAppInfo',
			'setZnifferState',
			'onUserLogged',
			'setControllerStatus',
			'setZnifferState',
		]),
		copyVersion() {
			const el = document.createElement('textarea')
			el.value = `zwave-js-ui: ${this.appInfo.appVersion}\nzwave-js: ${this.appInfo.zwaveVersion}\nhome id: ${this.appInfo.homeid}\nhome hex: ${this.appInfo.homeHex}`
			el.setAttribute('readonly', '')
			el.style.position = 'absolute'
			el.style.left = '-9999px'
			document.body.appendChild(el)
			el.select()
			document.execCommand('copy')
			document.body.removeChild(el)
			this.showSnackbar('Copied to clipboard')
		},
		async updatePassword() {
			try {
				const response = await ConfigApis.updatePassword(this.password)
				this.showSnackbar(
					response.message,
					response.success ? 'success' : 'error',
				)
				if (response.success) {
					this.closePasswordDialog()
					this.onUserLogged(response.user)
				}
			} catch (error) {
				this.showSnackbar(
					'Error while updating password, check console for more info',
					'error',
				)
				log.error(error)
			}
		},
		closePasswordDialog() {
			this.dialog_password = false
		},
		showPasswordDialog() {
			this.password = {}
			this.dialog_password = true
		},
		showFirmwareUpdateDialog(node) {
			this.firmwareUpdateNode = node
			this.firmwareUpdateDialog = true
		},
		async onNodeAdded({ node, result }) {
			if (!this.nodesManagerDialog) {
				await this.confirm2(
					'Node added',
					`<div class="d-flex flex-column align-center col">
					<i aria-hidden="true" class="v-icon notranslate material-icons theme--light text-success" style="font-size: 60px;">check_circle</i>
					<p class="mt-3 headline text-center">
						Node ${node.id} added with security ${node.security || 'None'}${
							result.lowSecurityReason
								? ` (${getEnumMemberName(
										SecurityBootstrapFailure,
										result.lowSecurityReason,
									)})`
								: ''
						}
					</p>
				</div>`,
					'info',
					{
						width: 500,
						confirmText: 'Close',
						cancelText: '',
					},
				)
			}
		},
		toggleDrawer() {
			if (['xs', 'sm', 'md'].indexOf(this.$vuetify.display.name) >= 0) {
				this.mini = false
				this.drawer = !this.drawer
			} else {
				this.mini = !this.mini
				this.drawer = true
			}
		},
		async confirm(title, text, level, options) {
			options = options || {}

			const levelMap = {
				warning: 'warning',
				alert: 'error',
			}

			options.color = options.color || levelMap[level] || 'primary'

			return this.$refs.confirm.open(title, text, options)
		},
		async confirm2(title, text, level, options) {
			options = options || {}

			const levelMap = {
				warning: 'warning',
				alert: 'error',
			}

			options.color = options.color || levelMap[level] || 'primary'

			return this.$refs.confirm2.open(title, text, options)
		},
		dismissSnackbar(toastId) {
			toast.dismiss(toastId)
		},
		showSnackbar(text, color, options = { timeout: 3000 }) {
			const { timeout, ...rest } = options
			const toastOptions = {
				duration: timeout || 3000,
				progressBar: true,
				cardProps: {
					color: 'info',
					minWidth: '300',
				},
				prependIcon: 'info',
				action: {
					buttonProps: {
						icon: 'close',
						size: 'small',
					},
					onClick: () => {},
				},
				...rest,
			}

			const iconMap = {
				error: 'error',
				success: 'check_circle',
				warning: 'warning',
				info: 'info',
			}
			toastOptions.cardProps.color = color || 'info'
			toastOptions.prependIcon = iconMap[color] || 'info'

			return toast(text, toastOptions)
		},
		showLoadingSnack(promise, options) {
			// return toast.toastOriginal.promise(promise, {
			// 	loading: options.loading || 'Loading...',
			// 	success: (data) => {
			// 		return options.successText || data
			// 	},
			// 	error: (data) => {
			// 		return options.errorText || data
			// 	},
			// 	richColors: true,
			// 	// action: {
			// 	// 	label: 'Close',
			// 	// 	onClick: () => {},
			// 	// },
			// })

			const loaderToastId = this.showSnackbar(
				options.loading || 'Loading...',
				'info',
				{
					timeout: Number.POSITIVE_INFINITY,
					loading: true, // indeterminate progress bar
				},
			)

			return promise
				.then((data) => {
					if (options.successText) {
						this.showSnackbar(options.successText, 'success')
					}
					return data
				})
				.catch((error) => {
					if (options.errorText) {
						this.showSnackbar(
							`${options.errorText}: ${error.message}`,
							'error',
						)
					}
					throw error
				})
				.finally(() => {
					// Dismiss loader toast
					toast.dismiss(loaderToastId)
				})
		},
		apiRequest(
			apiName,
			args = [],
			options = { infoSnack: true, errorSnack: true },
		) {
			return new Promise((resolve) => {
				if (this.socket.connected) {
					log.debug(
						`Sending API request: ${apiName} with args:`,
						args,
					)
					if (options.infoSnack) {
						this.showSnackbar(`API ${apiName} called`, 'info')
					}
					const data = {
						api: apiName,
						args: args,
					}
					this.socket.emit(socketActions.zwave, data, (response) => {
						log.debug(`API response for ${apiName}:`, response)
						if (!response.success) {
							log.error(
								`Error while calling ${apiName}:`,
								response,
							)
							if (options.errorSnack) {
								this.showSnackbar(
									`Error while calling ${apiName}: ${response.message}`,
									'error',
								)
							}
						}
						resolve(response)
					})
				} else {
					log.debug(
						`Socket disconnected, queueing API request: ${apiName} with args:`,
						args,
					)
					socketQueue.push({
						apiName,
						args,
						options,
						resolve: resolve,
					})
					// resolve({
					// 	success: false,
					// 	message: 'Socket disconnected',
					// })
					//this.showSnackbar('Socket disconnected', 'error')
				}
			})
		},
		updateStatus(status, color) {
			this.status = status
			this.statusColor = color
		},
		async showUpdateDialog() {
			const newVersion = this.appInfo.newConfigVersion

			const result = await this.confirm(
				'Config updates',
				newVersion
					? `<div style="text-align:center"><p>New <b>zwave-js</b> config version available: <code>${newVersion}</code>.</p><p>Mind that some changes may require a <b>re-interview</b> of affected devices</p></div>`
					: '<div style="text-align:center"><p>No updates available yet. Press on <b>CHECK</b> to trigger a new check.</p><p>By default checks are automatically done daily at midnight</p></div>',
				'info',
				{
					width: 500,
					cancelText: 'Close',
					confirmText: newVersion ? 'Install' : 'Check',
				},
			)

			if (result) {
				this.apiRequest(
					newVersion
						? 'installConfigUpdate'
						: 'checkForConfigUpdates',
					[],
					{
						infoSnack: false,
						errorSnack: true,
					},
				)

				this.showSnackbar(
					newVersion ? 'Installation started' : 'Check requested',
				)
			}
		},
		importFile(ext) {
			// Check for the various File API support.
			return new Promise((resolve, reject) => {
				if (
					window.File &&
					window.FileReader &&
					window.FileList &&
					window.Blob
				) {
					const input = document.createElement('input')
					input.type = 'file'
					input.addEventListener('change', (event) => {
						// Remove the input element after use
						input.remove()

						/** @type {Blob[]} */
						const files = event.target.files

						if (files && files.length > 0) {
							const file = files[0]

							let readPromise
							if (ext === 'buffer') {
								readPromise = file.arrayBuffer()
							} else {
								readPromise = file.text().then((text) => {
									if (ext === 'json') {
										try {
											return JSON.parse(text)
										} catch (e) {
											log.error('Error parsing JSON:', e)
											throw new Error(
												'Invalid JSON, check console for more info',
											)
										}
									}
									return text
								})
							}

							readPromise
								.then((data) => {
									log.debug('File loaded:', file.name, data)
									resolve({ data, file })
								})
								.catch((error) => {
									log.error('Error reading file:', error)
									this.showSnackbar(
										`Error reading file: ${error.message}`,
										'error',
									)
									reject(error)
								})
						}
					})

					input.click()
				} else {
					reject(Error('Unable to load file in this browser'))
				}
			})
		},
		exportConfiguration(data, fileName, ext) {
			ext = ext || 'json'
			const textMime = ['json', 'jsonl', 'txt', 'log', 'js', 'ts']
			const contentType = textMime.includes(ext)
				? 'text/plain'
				: 'application/octet-stream'
			const a = document.createElement('a')

			data =
				ext === 'json' && typeof data === 'object'
					? JSON.stringify(data, null, 2) // pretty print
					: data

			const blob = new Blob([data], {
				type: contentType,
			})

			document.body.appendChild(a)
			a.href = window.URL.createObjectURL(blob)
			a.download = fileName + '.' + (ext || 'json')
			a.target = '_self'
			a.click()
		},
		async restart() {
			const result = await this.confirm(
				'Restart',
				'Are you sure you want to restart ZUI?',
				'warning',
				{
					width: 400,
				},
			)

			if (result) {
				try {
					const data = await ConfigApis.restartGateway()

					if (data.success) {
						this.debugCaptureActive = false
					}

					this.showSnackbar(
						data.message,
						data.success ? 'success' : 'error',
					)
				} catch (error) {
					log.error(error)
				}
			}
		},
		async getConfig() {
			try {
				const data = await ConfigApis.getConfig()
				if (!data.success) {
					this.showSnackbar(
						'Error while retrieving configuration, check console',
						'error',
					)
				} else {
					this.init(data)

					if (data.deprecationWarning) {
						await this.confirm(
							'Z-Wave JS UI',
							`<h3 style="white-space:pre" class="text-center">If you are seeing this message it means that you are using the old <code>zwavejs2mqtt</code> docker tag.\nStarting from 8.0.0 version it is <b>DEPRECATED</b>, please use the new <code>zwave-js-ui</code> tag.</h3>
						<p class="mt-4 text-center">
						You can find more info about this change in <a target="_blank" href="https://github.com/zwave-js/zwavejs2mqtt/releases/tag/v8.0.0">v8.0.0 CHANGELOG</a>.
						</p>`,
							'info',
							{
								width: 1000,
								noCancel: true,
								confirmText: 'Got it',
								persistent: true,
							},
						)
					}

					if (
						(!data.settings ||
							!data.settings.zwave ||
							data.settings.zwave.enableStatistics ===
								undefined) &&
						!this.isSettingManagedExternally(
							'zwave.enableStatistics',
						)
					) {
						const result = await this.confirm(
							'Usage statistics',
							`<p>Please allow the <b>Z-Wave JS</b> project to collect some anonymized data regarding the devices
              you own so that we can generate statistics that allow us to better focus our development efforts.
              <b>This information is not tracked to any identifiable user or IP address and cannot be used to identify you</b>. Specifically, we'd like to collect:</p>

              • A <b>hash</b> of your network ID salted with a 32 byte randomly generated number, which is used to prevent duplicate records (this salted hash <b>cannot be undone</b> to reveal your network ID or identify you);</br>
              • <b>Name</b> and <b>version</b> of the application you are running;</br>
              • Information about which version of <code>node-zwave-js</code> you are running;</br>
              • The <b>manufacturer ID</b>, <b>product type</b>, <b>product ID</b>, and <b>firmware version</b> of each device that is part of your Z-Wave network.</br></br>

              <p>Information is sent <b>once a day</b> or, if you restart your network, when all nodes are ready. Collecting this information is critical to the user experience provided by Z-Wave JS.
              More information about the data that is collected and how it is used, including an example of the data collected, can be found <a target="_blank" href="https://zwave-js.github.io/node-zwave-js/#/data-collection/data-collection?id=usage-statistics">here</a>`,
							'info</p>',
							{
								width: 1000,
								cancelText: 'No 😢',
								confirmText: 'Ok 😍',
								persistent: true,
							},
						)

						const data = await ConfigApis.updateStats(result)

						if (data.success) {
							this.showSnackbar(
								`Statistics are ${
									data.enabled ? 'enabled' : 'disabled'
								}`,
							)
						} else {
							throw Error(data.message)
						}
					}

					await this.checkChangelog()
				}
			} catch (error) {
				this.showSnackbar(error.message, 'error')
				log.error(error)
			}
		},
		/**
		 * Applies the node list meta. `statusIsOlder` when a controller event
		 * arrived during the load: the meta was built before it
		 */
		onStateMeta(data, statusIsOlder) {
			if (data.info) this.setAppInfo(data.info)
			this.setZnifferState(data.zniffer)
			if (!statusIsOlder) {
				this.setControllerStatus({
					error: data.error,
					status: data.cntStatus,
					inclusionState: data.inclusionState,
				})
			}
			this.debugCaptureActive = data.debugCaptureActive
		},
		/**
		 * Asks the server for the detail of `ids` and hands it to `apply`
		 * inside the ack callback: an event sent after the reply can arrive
		 * in the same transport packet, and runs right after this callback.
		 */
		requestNodesDetail(ids, apply) {
			// the views offer a retry, and a reconnect reloads what they show
			if (!this.socket.connected) {
				return Promise.reject(new Error('Not connected'))
			}
			return new Promise((resolve, reject) => {
				this.socket
					.timeout(NODE_DETAIL_TIMEOUT_MS)
					.emit(
						socketActions.zwave,
						{ api: 'getNodesDetail', args: [ids] },
						(error, response) => {
							try {
								if (error) throw error
								if (!response.success) {
									throw new Error(response.message)
								}
								apply(response.result)
								resolve()
							} catch (e) {
								reject(e)
							}
						},
					)
			})
		},
		async reloadNodes(attempt = 0) {
			clearTimeout(nodesRetryTimer)
			const run = ++nodesReloadRun
			try {
				// events sent while the list streams must reach this socket
				await this.socket
					.timeout(NODES_SUBSCRIBE_TIMEOUT_MS)
					.emitWithAck(socketActions.subscribe, {
						channels: NODE_STATE_CHANNELS,
					})
			} catch (error) {
				log.warn('Node channels subscription not confirmed', error)
			}
			if (run !== nodesReloadRun) return

			try {
				const seen = controllerEvents
				await this.loadNodes({
					onMeta: (meta) =>
						this.onStateMeta(meta, controllerEvents !== seen),
				})
			} catch (error) {
				if (error.code === AUTH_FAILED_CODE) {
					this.logout()
					return
				}
				log.error('Error while loading nodes', error)
				// a newer reload owns the retries
				if (run !== nodesReloadRun) return
				if (attempt === 0) {
					this.showSnackbar(
						`Error while loading nodes: ${error.message}. Retrying...`,
						'error',
					)
				}
				// on reconnect the connect handler loads them again
				if (!this.socket?.connected) return
				nodesRetryTimer = setTimeout(
					() => this.reloadNodes(attempt + 1),
					Math.min(
						NODES_RETRY_MAX_MS,
						NODES_RETRY_BASE_MS * 2 ** attempt,
					),
				)
			}
		},
		stopNodesLoad() {
			nodesReloadRun++
			clearTimeout(nodesRetryTimer)
			this.cancelNodesLoad()
		},
		async startSocket() {
			if (
				this.auth === undefined ||
				this.socket ||
				!this.$route.meta ||
				!this.$route.meta.requiresAuth
			) {
				return
			}

			if (this.auth && (!this.user || !this.user.token)) {
				await this.logout()
				return
			}

			// Check if JWT token is expired before attempting connection
			if (this.auth && this.user?.token) {
				try {
					const payload = JSON.parse(
						atob(this.user.token.split('.')[1]),
					)
					if (payload.exp && payload.exp * 1000 < Date.now()) {
						log.warn('JWT token expired, logging out')
						await this.logout()
						return
					}
				} catch (e) {
					log.warn('Invalid JWT token, logging out')
					await this.logout()
					return
				}
			}

			const auth = this.auth ? { token: this.user.token } : undefined

			this.socket = io('/', {
				path: location.pathname
					? location.pathname + 'socket.io'
					: undefined,
				auth: auth,
				rejectUnauthorized: false,
			})

			this.subscribeChannels([
				...NODE_STATE_CHANNELS,
				'firmware',
				'znifferState',
			])

			this.setNodeDetailRequester(this.requestNodesDetail)

			this.socket.on('connect', () => {
				this.updateStatus('Connected', 'success')
				log.info('Socket connected')

				this.reloadNodes()

				if (socketQueue.length > 0) {
					socketQueue.forEach((item) => {
						this.apiRequest(
							item.apiName,
							item.args,
							item.options,
						).then(item.resolve)
					})
					socketQueue = []
				}
			})

			this.socket.on('disconnect', () => {
				log.info('Socket disconnected')
				this.updateStatus('Disconnected', 'error')
			})

			this.socket.on('connect_error', (err) => {
				log.warn('Socket connect error', err.message)
				// The client never retries a middleware rejection, so the first one is final
				if (err.message === SOCKET_AUTH_ERROR) {
					if (this.auth) {
						log.warn('Socket rejected by server auth, logging out')
						this.logout()
					} else {
						// logout() only redirects when this.auth is set: re-check it first
						log.warn(
							'Socket rejected by server auth, re-checking auth',
						)
						this.checkAuth()
					}
					return
				}
				this.updateStatus('Reconnecting', 'warning')
			})

			this.socket.on('error', (err) => {
				log.info('Socket error', err)
			})

			this.socket.on('reconnecting', () => {
				this.updateStatus('Reconnecting', 'warning')
			})

			if (log.enabledFor(logger.DEBUG)) {
				this.socket.onAny((eventName, ...args) => {
					if (
						![
							socketEvents.nodeEvent,
							socketEvents.debug,
							socketEvents.statistics,
						].includes(eventName)
					) {
						log.debug('Socket event', eventName, args)
					}
				})
			}

			this.socket.on(socketEvents.nodesReload, () => this.reloadNodes())

			this.socket.on(socketEvents.info, this.setAppInfo.bind(this))

			this.socket.on(socketEvents.connected, this.setAppInfo.bind(this))
			this.socket.on(socketEvents.controller, (data) => {
				controllerEvents++
				this.setControllerStatus(data)
			})

			// node changes go through applyNodeEvent, which holds them back while the list loads
			const onNodeEvent =
				(action, getId) =>
				(data, ...args) =>
					this.applyNodeEvent(getId(data), action, data, ...args)
			const byId = (data) => data.id
			const byNodeId = (data) => data.nodeId

			this.socket.on(
				socketEvents.nodeUpdated,
				onNodeEvent('updateNode', byId),
			)
			this.socket.on(
				socketEvents.nodeRemoved,
				onNodeEvent('removeNode', byId),
			)
			this.socket.on(socketEvents.nodeAdded, this.onNodeAdded.bind(this))

			this.socket.on(
				socketEvents.valueRemoved,
				onNodeEvent('removeValue', byNodeId),
			)
			this.socket.on(
				socketEvents.valueUpdated,
				onNodeEvent('updateValue', byNodeId),
			)
			this.socket.on(
				socketEvents.metadataUpdated,
				onNodeEvent('setValue', byNodeId),
			)
			this.socket.on(
				socketEvents.statistics,
				onNodeEvent('setStatistics', byNodeId),
			)
			this.socket.on(
				socketEvents.nodeEvent,
				onNodeEvent('addNodeEvent', byNodeId),
			)

			this.socket.on(
				socketEvents.grantSecurityClasses,
				this.onGrantSecurityClasses.bind(this),
			)

			this.socket.on(socketEvents.znifferState, (data) => {
				this.setZnifferState(data)
			})

			this.socket.on(
				socketEvents.otwFirmwareUpdate,
				this.onOTWFirmwareUpdate.bind(this),
			)
			// don't await this, will cause a loop of calls
			this.getConfig()
		},
		async logout() {
			const user = Object.assign({}, this.user)
			localStorage.setItem('user', JSON.stringify(user))
			localStorage.removeItem('logged')
			this.stopNodesLoad()

			if (this.socket) {
				this.socket.close()
				this.socket = null
			}

			if (this.auth) {
				try {
					await ConfigApis.logout()
					this.showSnackbar('Logged out', 'success')
				} catch (error) {
					this.showSnackbar('Logout failed', 'error')
				}

				if (this.$route.path !== Routes.login) {
					this.$router.push(Routes.login)
				}
			}
		},
		// get config, used to check if gateway is used with auth or not
		async checkAuth() {
			this.error = false
			try {
				const data = await ConfigApis.isAuthEnabled()
				if (!data.success) {
					throw Error(
						data.message || 'Error while checking authorizations',
					)
				} else {
					const newAuth = data.data === true
					const oldAuth = this.auth

					useBaseStore().auth = newAuth

					if (oldAuth !== undefined && oldAuth !== newAuth) {
						await this.logout()
					}

					if (!newAuth && this.$route.path === Routes.login) {
						this.$router.push(
							localStorage.getItem('nextUrl') || Routes.main,
						)
						localStorage.removeItem('nextUrl')
					}
					this.startSocket()
				}
			} catch (error) {
				// in case of a redirect (302) trigger a page reload
				// needed to fix external auth issues #3427
				const statusCode = error.response?.status
				if (
					[302, 401].includes(statusCode) ||
					error.response?.type === 'opaqueredirect'
				) {
					// reload current page, be sure this doesn't hits cache, add a random query param
					location.search = `?auth=${uuid()}`
					return
				}
				setTimeout(() => (this.error = error.message), 1000)
				log.error(error)
			}
		},
		async handleFwUpdateResponse(response) {
			const result = response.result

			const title = `Firmware update ${
				result.success ? 'success' : 'failed'
			}`

			let message = ''
			let showDialog = true

			if (result.success) {
				if (
					result.status ===
					FirmwareUpdateStatus.OK_WaitingForActivation
				) {
					message =
						'<p>The firmware must be activated <b>manually</b>, likely by pushing a button on the device.</p>'
				} else if (
					result.status === FirmwareUpdateStatus.OK_RestartPending
				) {
					// Don't show dialog for restart pending - device will restart automatically
					showDialog = false
				} else if (
					// status is OK_NoRestart
					result.waitTime &&
					!result.reInterview
				) {
					message = `<p>Please wait <b>${result.waitTime}</b> seconds before interacting with the device again.<p>`
				}

				if (result.reInterview) {
					if (result.waitTime) {
						message +=
							'<p>Afterwards the device will be <b>re-interviewed</b>.<p>'
					} else {
						message +=
							'<p>The device will now be <b>re-interviewed</b>.<p>'
					}

					message +=
						'<p>Wait until the interview is done before interacting with the device again.<p/>'
				}
			} else {
				switch (result.status) {
					case FirmwareUpdateStatus.Error_Timeout:
						message =
							'There was a timeout during the firmware update.'
						break
					case FirmwareUpdateStatus.Error_Checksum:
						message = 'Invalid checksum'
						break
					case FirmwareUpdateStatus.Error_TransmissionFailed:
						message = 'The transmission failed or was aborted'
						break
					case FirmwareUpdateStatus.Error_InvalidManufacturerID:
						message = 'The manufacturer ID is invalid'
						break
					case FirmwareUpdateStatus.Error_InvalidFirmwareID:
						message = 'The firmware ID is invalid'
						break
					case FirmwareUpdateStatus.Error_InvalidFirmwareTarget:
						message = 'The firmware target is invalid'
						break
					case FirmwareUpdateStatus.Error_InvalidHeaderInformation:
					case FirmwareUpdateStatus.Error_InvalidHeaderFormat:
						message = 'The firmware header is invalid'
						break
					case FirmwareUpdateStatus.Error_InsufficientMemory:
						message =
							'The device does not have enough memory to perform the firmware update'
						break
					case FirmwareUpdateStatus.Error_InvalidHardwareVersion:
						message = 'The hardware version is invalid'
						break
				}
			}

			// Only show the dialog if there's a meaningful message that requires user acknowledgment
			if (showDialog && message) {
				this.confirm(title, message, 'info', {
					confirmText: 'Ok',
					noCancel: true,
					color: result.success ? 'success' : 'error',
				})
			}
		},
		async getRelease(project, version) {
			try {
				const response = await fetch(
					`https://api.github.com/repos/zwave-js/${project}/releases/${
						version === 'latest' ? 'latest' : 'tags/' + version
					}`,
				)
				const data = await response.json()
				return data
			} catch (error) {
				log.error(error)
			}
		},
		async getChangelogs(project, prevTag, nextTag, parseChangelog) {
			const changelogs = []

			try {
				const response = await fetch(
					`https://api.github.com/repos/zwave-js/${project}/releases`,
				)
				const data = await response.json()

				let start = false
				let maxParse = 10

				for (const release of data) {
					if (release.tag_name === prevTag) {
						break
					}

					if (release.tag_name === nextTag) {
						start = true
					}

					if (!start) continue

					if (release.draft || release.prerelease) continue

					changelogs.push(parseChangelog(release, changelogs.length))

					if (--maxParse === 0) break

					// if last version is not defined just print the last
					if (!prevTag) break
				}
			} catch (error) {
				log.error(error)
			}

			return changelogs
		},
		async checkChangelog() {
			const settings = useBaseStore().gateway

			const versions = settings?.versions

			// Skip GitHub API call if both features are disabled
			if (!settings.notifyNewVersions && settings?.disableChangelog) {
				return
			}

			// get changelog from github latest release
			try {
				const latest = await this.getRelease('zwave-js-ui', 'latest')

				if (!latest?.tag_name) return
				const currentVersion = import.meta.env.VITE_VERSION
				const latestVersion = latest.tag_name.replace('v', '')

				if (
					latestVersion !== currentVersion &&
					settings.notifyNewVersions
				) {
					this.showSnackbar(
						`New version available: ${latest.tag_name}`,
						'info',
						15000,
					)
				}

				if (settings?.disableChangelog) return

				const { default: md } = await import('markdown-it')

				if (versions?.app !== currentVersion) {
					const appChangelogs = await this.getChangelogs(
						'zwave-js-ui',
						versions?.app ? 'v' + versions?.app : null,
						'v' + currentVersion,
						(release, i) => {
							release.body = release.body.replace(
								new RegExp(
									`#+ \\[${release.tag_name.replace(
										'v',
										'',
									)}\\]\\([^\\)]+\\)`,
									'g',
								),
								`${i === 0 ? '# UI\n---\n' : ''}## [${
									release.tag_name
								}](https://github.com/zwave-js/zwave-js-ui/releases/tag/${
									release.tag_name
								})`,
							)

							let changelog = md()
								.render(release.body)
								.replace('</h2>', '</h2></br>')

							if (i === 0) {
								changelog = changelog.replace(
									'<h2>',
									'</br><h2>',
								)
							}

							return changelog
						},
					)

					let changelog = appChangelogs.join('</br>')

					if (this.appInfo.zwaveVersion !== versions?.driver) {
						const driverChangelogs = await this.getChangelogs(
							'node-zwave-js',
							versions?.driver ? 'v' + versions?.driver : null,
							'v' + this.appInfo.zwaveVersion,
							(release, i) => {
								const changelog = md()
									.render(release.body)
									.replace(
										/#(\d+)/g,
										'<a target="_blank" href="https://github.com/zwave-js/node-zwave-js/pull/$1">#$1</a>',
									)

								return `${
									i === 0
										? '</br><h1>Driver</h1><hr><br>'
										: ''
								}<h2><a target="_blank" href="https://github.com/zwave-js/node-zwave-js/releases/tag/${
									release.tag_name
								}">${
									release.tag_name
								}</a></h2></br>${changelog}</br>`
							},
						)

						changelog += driverChangelogs.join('')
					}

					if (this.appInfo.serverVersion !== versions?.server) {
						const serverChangelogs = await this.getChangelogs(
							'zwave-js-server',
							versions?.server || null,
							this.appInfo.serverVersion,
							(release, i) => {
								let changelog = md()
									.render(release.body)
									.replace(
										"<h2>What's Changed</h2>",
										'<h3>Changes</h3>',
									)
									.replace(
										/#(\d+)/g,
										'<a target="_blank" href="https://github.com/zwave-js/zwave-js-server/pull/$1">#$1</a>',
									)

								// remove everything after "⬆️ Dependencies"
								changelog = changelog.substr(
									0,
									changelog.indexOf('⬆️ Dependencies') - 1,
								)

								return `${
									i === 0
										? '</br><h1>Server</h1><hr><br>'
										: ''
								}<h2><a target="_blank" href="https://github.com/zwave-js/zwave-js-server/releases/tag/${
									release.tag_name
								}">v${
									release.tag_name
								}</a></h2></br>${changelog}</br>`
							},
						)

						changelog += serverChangelogs.join('')
					}

					// ensure all links are opened in new tab
					changelog = changelog.replace(
						/<a href="/g,
						'<a target="_blank" href="',
					)

					// downgrades could create empty changelogs
					if (!changelog.trim()) return

					// means we never saw the changelog for this version
					const result = await this.confirm(
						`Changelog`,
						`<div style="line-height: 1.5rem;" class="pa-4">${changelog}</div>`,
						'info',
						{
							width: 1000,
							cancelText: '',
							confirmText: 'OK',
							persistent: true,
							inputs: [
								{
									type: 'checkbox',
									label: 'Disable changelogs',
									key: 'dontShowAgain',
									hint: 'Enable this to never show changelogs on next updates',
								},
							],
						},
					)

					await ConfigApis.updateVersions(result?.dontShowAgain)
				}
			} catch (error) {
				log.error(error)
			}
		},
	},
	beforeMount() {
		manager.register(instances.APP, this)
		this.title = this.$route.name || ''
		this.checkAuth()
	},
	mounted() {
		if (this.$vuetify.display.lg || this.$vuetify.display.xl) {
			this.toggleDrawer()
		}

		if (window.location.hash.includes('#no-topbar')) {
			this.hideTopbar = true
		}

		document.addEventListener(
			'swUpdated',
			(event) => {
				this.confirm(
					'Update available',
					'New version available, do you want to refresh the page?',
					'info',
					{
						cancelText: 'No',
						confirmText: 'Yes',
						width: 400,
					},
				).then(async (result) => {
					if (result) {
						await event.detail.updateSW()
						// Wait for the new service worker to take control before reloading
						if (navigator.serviceWorker) {
							await new Promise((resolve) => {
								const onControllerChange = () => {
									navigator.serviceWorker.removeEventListener(
										'controllerchange',
										onControllerChange,
									)
									resolve()
								}
								navigator.serviceWorker.addEventListener(
									'controllerchange',
									onControllerChange,
								)
							})
						}
						window.location.reload()
					}
				})
			},
			{ once: true },
		)

		// system dark mode
		const darkMode = useBaseStore().uiState.darkMode

		// this is needed to prevent the theme switch on load
		// this will be overriden by settings value once `initSettings`
		// base store method is called
		this.$vuetify.theme.change(darkMode ? 'dark' : 'light')
	},
	beforeUnmount() {
		this.unbindEvents()
		this.stopNodesLoad()
		if (this.socket) this.socket.close()
	},
}
</script>

<style scoped>
/* Skip link for keyboard accessibility */
.skip-link {
	position: absolute;
	top: -40px;
	left: 0;
	background: #1976d2;
	color: white;
	padding: 8px 16px;
	text-decoration: none;
	z-index: 9999;
	border-radius: 0 0 4px 0;
}

.skip-link:focus {
	top: 0;
}

.v-tabs :deep(.smaller-min-width-tabs) {
	min-width: 60px;
}

:deep(:where([data-sonner-toaster][data-y-position='top'])) {
	top: 70px !important;
	right: 10px !important;
}

@media (max-width: 600px) {
	:deep(:where([data-sonner-toaster][data-y-position='top'])) {
		top: 10px !important;
	}
}
</style>
