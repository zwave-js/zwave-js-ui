<template>
	<div class="fill-height">
		<v-expansion-panels v-model="openPanel">
			<v-expansion-panel>
				<v-expansion-panel-title> Options </v-expansion-panel-title>
				<v-expansion-panel-text>
					<v-row>
						<v-col>
							<v-list-subheader>Filters</v-list-subheader>

							<v-autocomplete
								:items="locations"
								v-model="locationsFilter"
								multiple
								label="Locations filter"
								clearable
								chips
								closable-chips
								variant="solo"
							>
								<template #append>
									<v-btn
										v-tooltip:bottom="'Invert selection'"
										@click="
											invertLocationsFilter =
												!invertLocationsFilter
										"
										icon="loop"
										:color="
											invertLocationsFilter
												? 'primary'
												: ''
										"
										:class="
											invertLocationsFilter
												? 'border-primary'
												: ''
										"
									/>
								</template>
							</v-autocomplete>

							<v-autocomplete
								:items="allNodes"
								v-model="nodesFilter"
								multiple
								label="Nodes filter"
								clearable
								item-title="_name"
								item-value="id"
								chips
								closable-chips
								variant="solo"
							>
								<template #append>
									<v-btn
										v-tooltip:bottom="'Invert selection'"
										@click="
											invertNodesFilter =
												!invertNodesFilter
										"
										icon="loop"
										:color="
											invertNodesFilter ? 'primary' : ''
										"
										:class="
											invertNodesFilter
												? 'border-primary'
												: ''
										"
									/>
								</template>
							</v-autocomplete>

							<v-checkbox
								v-model="showReturnRoutes"
								label="Show return routes"
								:disabled="selectedNodes.length === 0"
							></v-checkbox>

							<v-checkbox
								v-model="showApplicationRoutes"
								label="Show priority routes"
								:disabled="selectedNodes.length === 0"
							></v-checkbox>

							<v-checkbox
								v-model="showNeighbors"
								label="Show neighbors"
								hint="Lines between nodes that list each other, from the neighbor tables. Useful when the controller doesn't report routes."
								persistent-hint
							></v-checkbox>
						</v-col>
					</v-row>
				</v-expansion-panel-text>
			</v-expansion-panel>
		</v-expansion-panels>

		<div class="mt-5" style="height: calc(100% - 95px)">
			<v-col
				align-self="center"
				class="text-center"
				v-show="loading"
				cols="12"
			>
				<v-progress-circular
					:size="50"
					color="primary"
					indeterminate
				></v-progress-circular>
			</v-col>
			<v-col
				class="fill-height graph-canvas"
				:style="{ opacity: loading ? 0 : '' }"
				cols="12"
				ref="container"
				v-resize="onResize"
			>
				<!-- top left: vis-network's buttons take the bottom corners -->
				<mesh-legend
					mode="graph"
					:neighbors="showNeighbors"
					below
					class="graph-legend"
				/>
				<div
					:style="{
						height: containerHeight + 'px',
					}"
					ref="content"
				></div>
				<v-menu
					v-model="showMenu"
					:close-on-content-click="false"
					location="bottom left"
					:style="{
						position: 'fixed',
						left: menuX + 'px',
						top: menuY + 'px',
					}"
				>
					<v-card v-if="hoverNode">
						<v-list-subheader class="ml-2 font-weight-bold">{{
							hoverNode._name
						}}</v-list-subheader>

						<v-divider></v-divider>

						<v-list
							style="min-width: 300px; background: transparent"
							density="compact"
							class="pa-0 text-caption"
						>
							<v-list-item density="compact">
								ID
								<template #append>
									<span class="align-end font-weight-bold">{{
										hoverNode.id
									}}</span>
								</template>
							</v-list-item>
							<v-list-item density="compact">
								Product
								<template #append>
									<span class="align-end font-weight-bold">{{
										hoverNode.productLabel +
										(hoverNode.productDescription
											? ' (' +
												hoverNode.productDescription +
												')'
											: '')
									}}</span>
								</template>
							</v-list-item>
							<v-list-item density="compact">
								Power
								<template #append>
									<span class="align-end font-weight-bold">{{
										hoverNode.minBatteryLevel
											? hoverNode.minBatteryLevel + '%'
											: 'MAIN'
									}}</span>
								</template>
							</v-list-item>
							<v-list-item density="compact">
								Neighbors
								<template #append>
									<span class="align-end font-weight-bold">{{
										hoverNode.neighbors.join(', ') || 'None'
									}}</span>
								</template>
							</v-list-item>
							<v-list-item v-if="hoverHealth" density="compact">
								Health
								<template #append>
									<span
										class="align-end font-weight-bold"
										:style="{ color: hoverHealth.color }"
										>{{ hoverHealth.text }}</span
									>
								</template>
							</v-list-item>
						</v-list>
					</v-card>
				</v-menu>
			</v-col>
		</div>
	</div>
</template>

<style>
.graph-canvas {
	position: relative;
}

.graph-legend {
	position: absolute;
	top: 12px;
	left: 12px;
	z-index: 1;
}

/* vis-network ships its nav icons as PNGs with a 60%-white disc baked in, which
   composites to gray on a dark canvas. Mask the shape instead so the glyph takes
   the theme's foreground colour. */
.vis-navigation .vis-button {
	background-color: rgb(var(--v-theme-on-surface)) !important;
	background-image: none !important;
	-webkit-mask: var(--nav-icon) center / 22px 22px no-repeat;
	mask: var(--nav-icon) center / 22px 22px no-repeat;
	opacity: 0.7;
}

.vis-navigation .vis-button:hover {
	opacity: 1;
	box-shadow: none !important;
}

.vis-navigation .vis-button:active {
	box-shadow: none !important;
}

.vis-navigation .vis-button.vis-up {
	--nav-icon: url("data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20viewBox%3D'0%200%2024%2024'%3E%3Cpath%20d%3D'M13%2020h-2V8l-5.5%205.5-1.42-1.42L12%204.16l7.92%207.92-1.42%201.42L13%208v12z'%2F%3E%3C%2Fsvg%3E");
}

.vis-navigation .vis-button.vis-down {
	--nav-icon: url("data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20viewBox%3D'0%200%2024%2024'%3E%3Cpath%20d%3D'M11%204h2v12l5.5-5.5%201.42%201.42L12%2019.84l-7.92-7.92L5.5%2010.5%2011%2016V4z'%2F%3E%3C%2Fsvg%3E");
}

.vis-navigation .vis-button.vis-left {
	--nav-icon: url("data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20viewBox%3D'0%200%2024%2024'%3E%3Cpath%20d%3D'M20%2011v2H8l5.5%205.5-1.42%201.42L4.16%2012l7.92-7.92L13.5%205.5%208%2011h12z'%2F%3E%3C%2Fsvg%3E");
}

.vis-navigation .vis-button.vis-right {
	--nav-icon: url("data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20viewBox%3D'0%200%2024%2024'%3E%3Cpath%20d%3D'M4%2013v-2h12L10.5%205.5l1.42-1.42L19.84%2012l-7.92%207.92-1.42-1.42L16%2013H4z'%2F%3E%3C%2Fsvg%3E");
}

.vis-navigation .vis-button.vis-zoomIn {
	--nav-icon: url("data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20viewBox%3D'0%200%2024%2024'%3E%3Cpath%20d%3D'M15.5%2014h-.79l-.28-.27A6.47%206.47%200%200%200%2016%209.5%206.5%206.5%200%201%200%209.5%2016c1.61%200%203.09-.59%204.23-1.57l.27.28v.79l5%204.99L20.49%2019l-4.99-5zm-6%200C7.01%2014%205%2011.99%205%209.5S7.01%205%209.5%205%2014%207.01%2014%209.5%2011.99%2014%209.5%2014zM12%2010h-2v2H9v-2H7V9h2V7h1v2h2v1z'%2F%3E%3C%2Fsvg%3E");
}

.vis-navigation .vis-button.vis-zoomOut {
	--nav-icon: url("data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20viewBox%3D'0%200%2024%2024'%3E%3Cpath%20d%3D'M15.5%2014h-.79l-.28-.27A6.47%206.47%200%200%200%2016%209.5%206.5%206.5%200%201%200%209.5%2016c1.61%200%203.09-.59%204.23-1.57l.27.28v.79l5%204.99L20.49%2019l-4.99-5zm-6%200C7.01%2014%205%2011.99%205%209.5S7.01%205%209.5%205%2014%207.01%2014%209.5%2011.99%2014%209.5%2014zM7%209h5v1H7V9z'%2F%3E%3C%2Fsvg%3E");
}

.vis-navigation .vis-button.vis-zoomExtends {
	--nav-icon: url("data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20viewBox%3D'0%200%2024%2024'%3E%3Cpath%20d%3D'M5%205h5v2H7v3H5V5zm9%200h5v5h-2V7h-3V5zM5%2014h2v3h3v2H5v-5zm12%200h2v5h-5v-2h3v-3z'%2F%3E%3C%2Fsvg%3E");
}
</style>

<script>
import { Network } from 'vis-network'
import 'vis-network/styles/vis-network.css'
// when need to test this, just uncomment this line and find replace `this.nodes` with `testNodes`
// import fakeNodes from '@/assets/testNodes.json'
import { ProtocolDataRate, RouteKind } from '@zwave-js/core'
import { uuid, arraysEqual } from '../../lib/utils'
import MeshLegend from './MeshLegend.vue'
import {
	CONTROLLER_COLOR,
	DEAD_COLOR,
	HEALTH_CHIP_TEXT,
	HEALTH_COLORS,
	LINE_STYLES,
	UNKNOWN_COLOR,
	hopColor,
	hopLevel,
	labelOf,
	meshHealth,
	neighborPairs,
	rateColor,
	rssiLabel,
	toRssi,
} from '../../lib/meshView.js'
import useBaseStore from '../../stores/base.js'
import { mapState } from 'pinia'

// vis-network's own edge label defaults
const EDGE_FONT_COLOR = '#343434'
const EDGE_FONT_BACKGROUND = 'none'
const EDGE_FONT_STROKE = 2

const ReturnRouteKind = {
	PRIORITY: 20,
	CUSTOM: 21,
}

export default {
	components: { MeshLegend },
	props: {
		nodes: {
			type: [Array],
		},
	},
	computed: {
		...mapState(useBaseStore, ['controllerNode']),
		content() {
			return this.$refs.content
		},
		fontColor() {
			return this.isDark ? '#ddd' : '#333'
		},
		isDark() {
			return this.$vuetify.theme.current.dark
		},
		locations() {
			// get unique locations array from nodes
			return this.allNodes.reduce((acc, node) => {
				if (node.loc && acc.indexOf(node.loc) === -1) {
					acc.push(node.loc)
				}
				return acc
			}, [])
		},
		filteredNodes() {
			return this.allNodes.filter((n) => {
				if (n.isControllerNode) {
					return true
				}

				let toAdd = false

				// check if node is in selected locations
				if (this.locationsFilter.length > 0) {
					if (this.invertLocationsFilter) {
						toAdd = !this.locationsFilter.includes(n.loc)
					} else {
						toAdd = this.locationsFilter.includes(n.loc)
					}
				}

				// if not in current locations, check if it's on selected nodes
				if (!toAdd && this.nodesFilter.length > 0) {
					if (this.invertNodesFilter) {
						toAdd = !this.nodesFilter.includes(n.id)
					} else {
						toAdd = this.nodesFilter.includes(n.id)
					}
				}

				return toAdd
			})
		},
		allNodes() {
			return this.nodes.filter((node) => !node.virtual) // replace this with `fakeNodes` when testing
		},
		// the same marks as the floorplan map
		health() {
			return meshHealth(this.allNodes)
		},
		hoverHealth() {
			const flag =
				this.hoverNode && this.health.nodes.get(this.hoverNode.id)
			return flag
				? {
						text: flag.reasons.join(', '),
						color: HEALTH_COLORS[flag.level],
					}
				: null
		},
	},
	network: null, // do not make this reactive, see https://github.com/visjs/vis-network/issues/173#issuecomment-541435420
	unsubscribeUpdate: null, // pinia update action unsubscribe function
	_routesFetchedFor: new Set(), // de-duplicates route fetch requests per node
	data() {
		return {
			openPanel: -1,
			hoverNodeTimeout: null,
			containerHeight: 400,
			selectedNodes: [],
			showReturnRoutes: true,
			showApplicationRoutes: true,
			showNeighbors: useBaseStore().getPreference('meshGraph', {
				showNeighbors: false,
			}).showNeighbors,
			menuX: 0,
			menuY: 0,
			showMenu: false,
			hoverNode: null,
			locationsFilter: [],
			invertLocationsFilter: false,
			nodesFilter: [],
			invertNodesFilter: false,
			refreshTimeout: null,
			updateTimeout: null,
			loading: false,
			priorityEdges: {}, // keeps track of the edges that should be shown in overview
		}
	},
	watch: {
		health() {
			this.applyHealth()
		},
		filteredNodes(val, oldVal) {
			if (!arraysEqual(val, oldVal)) {
				this.selectedNodes = val.map((n) => n.id)
				this.setSelection()
			}
		},
		showReturnRoutes(v) {
			// hide/show all edges with returnRoute = true
			if (
				this.network &&
				!this.loading &&
				this.selectedNodes.length > 0
			) {
				const { edges } = this.network.body.data

				const edgesToUpdate = []

				edges.forEach((e) => {
					if (e.routeKind >= ReturnRouteKind.PRIORITY) {
						edgesToUpdate.push({
							id: e.id,
							hidden: !v,
						})
					}
				})

				edges.update(edgesToUpdate)
			}
		},
		showApplicationRoutes(v) {
			// hide/show all edges with returnRoute = false
			if (
				this.network &&
				!this.loading &&
				this.selectedNodes.length > 0
			) {
				const { edges } = this.network.body.data

				const edgesToUpdate = []

				edges.forEach((e) => {
					if (e.routeKind === RouteKind.Application) {
						edgesToUpdate.push({
							id: e.id,
							hidden: !v,
						})
					}
				})

				edges.update(edgesToUpdate)
			}
		},
		showNeighbors(v) {
			useBaseStore().savePreferences({
				meshGraph: { showNeighbors: v },
			})
			if (this.network && !this.loading) {
				this.syncNeighbors()
				this.handleSelectNode({ nodes: this.selectedNodes }, true)
				// neighbor lines take part in the layout
				this.stabilizeGraph()
			}
		},
	},
	mounted() {
		this.paintGraph()

		this.unsubscribeUpdate = useBaseStore().$onAction(
			({ name, args, after }) => {
				if (name === 'updateMeshGraph') {
					if (this.updateTimeout) {
						clearTimeout(this.updateTimeout)
					}
					this.updateTimeout = setTimeout(
						this.onNodeUpdate.bind(this, args[0]),
						1000,
					)
				} else if (name === 'initNodes') {
					this.debounceRefresh()
				} else if (name === 'updateNode') {
					after(() => {
						this.onNodeUpdatedOrAdded(args[0])
					})
				} else if (name === 'removeNode') {
					this.onNodeRemoved(args[0])
				}
			},
		)
	},
	beforeUnmount() {
		if (this.refreshTimeout) {
			clearTimeout(this.refreshTimeout)
		}

		if (this.updateTimeout) {
			clearTimeout(this.updateTimeout)
		}

		if (this.hoverNodeTimeout) {
			clearTimeout(this.hoverNodeTimeout)
		}

		this.destroyNetwork()

		this.unsubscribeUpdate()
	},
	methods: {
		onResize() {
			// when container resizes get its height and set content to that
			// so that the graph can be resized
			this.containerHeight = this.$refs.container.$el.offsetHeight
			const maxHeight = window.innerHeight - 180
			// prevent to grow bigger then window height
			if (this.containerHeight > maxHeight) {
				this.containerHeight = maxHeight
			}
		},
		destroyNetwork() {
			if (this.network) {
				this.network.destroy()
				this.network = null
				this.content.innerHTML = ''
			}
		},
		debounceRefresh() {
			if (this.refreshTimeout) {
				clearTimeout(this.refreshTimeout)
			}

			this.loading = true

			this.refreshTimeout = setTimeout(this.paintGraph.bind(this), 1000)
		},
		onNodeUpdate(node) {
			if (this.updateTimeout) {
				clearTimeout(this.updateTimeout)
			}

			if (this.network && !this.loading) {
				const { nodes, edges } = this.network.body.data

				// collect old edges for this node, keyed by signature
				const oldEdgesByKey = {} // key => [edge, ...]
				const allOtherEdges = {} // edgeId => [edge, ...]

				edges.forEach((e) => {
					if (e.oneWay || e.neighbor) return
					if (e.routeOf === node.id) {
						const key = `${e.from}-${e.to}-${e.routeKind}`
						if (!oldEdgesByKey[key]) {
							oldEdgesByKey[key] = []
						}
						oldEdgesByKey[key].push(e)
					} else {
						const edgeId = this.getEdgeId(e)
						if (allOtherEdges[edgeId]) {
							allOtherEdges[edgeId].push(e)
						} else {
							allOtherEdges[edgeId] = [e]
						}
					}
				})

				// clear priorityEdges for this node's old edges
				for (const key in oldEdgesByKey) {
					for (const e of oldEdgesByKey[key]) {
						const edgeId = this.getEdgeId(e)
						if (this.priorityEdges[edgeId]?.id === e.id) {
							delete this.priorityEdges[edgeId]
						}
					}
				}

				// parse new edges
				const result = this.parseNode(node)

				// match new edges to old ones by signature, reuse IDs
				const edgesToUpdate = []
				const edgesToAdd = []
				const usedOldIds = new Set()

				for (const newEdge of result.edges) {
					const key = `${newEdge.from}-${newEdge.to}-${newEdge.routeKind}`
					const oldPool = oldEdgesByKey[key]
					const oldEdge =
						oldPool && oldPool.find((e) => !usedOldIds.has(e.id))

					if (oldEdge) {
						usedOldIds.add(oldEdge.id)
						newEdge.id = oldEdge.id
						edgesToUpdate.push(newEdge)
					} else {
						edgesToAdd.push(newEdge)
					}
				}

				// remove unmatched old edges
				const edgesToRemove = []
				for (const key in oldEdgesByKey) {
					for (const e of oldEdgesByKey[key]) {
						if (!usedOldIds.has(e.id)) {
							edgesToRemove.push(e.id)
						}
					}
				}

				// update priorityEdges for removed edges that were priorities
				for (const eId of edgesToRemove) {
					const removedEdge = edges.get(eId)
					if (!removedEdge) continue
					const edgeId = this.getEdgeId(removedEdge)

					// only recompute if the removed edge was the current priority
					if (
						this.priorityEdges[edgeId] &&
						this.priorityEdges[edgeId].id === eId
					) {
						const candidates = allOtherEdges[edgeId]
						if (candidates && candidates.length > 0) {
							this.priorityEdges[edgeId] = candidates.reduce(
								(prev, curr) =>
									prev.protocolDataRate >
									curr.protocolDataRate
										? prev
										: curr,
							)
						} else {
							delete this.priorityEdges[edgeId]
						}
					}
				}

				edges.remove(edgesToRemove)
				edges.update(edgesToUpdate)
				edges.add(edgesToAdd)
				nodes.update(result.node)

				// node has no routes yet, request them (once per node)
				const hadNoEdges = Object.keys(oldEdgesByKey).length === 0
				if (
					hadNoEdges &&
					result.edges.length === 0 &&
					!this._routesFetchedFor.has(node.id)
				) {
					this._routesFetchedFor.add(node.id)
					this.$emit('node-added', node)
				}

				const params = {
					nodes: this.selectedNodes,
				}

				this.network.setSelection(params)
				this.handleSelectNode(params, true)
			}
		},
		stabilizeGraph() {
			if (!this.network) return
			this.network.setOptions({
				physics: {
					enabled: true,
					stabilization: { fit: false },
				},
			})
			this.network.once('stabilizationIterationsDone', () => {
				this.network.setOptions({ physics: false })
			})
			this.network.stabilize()
		},
		onNodeUpdatedOrAdded(n) {
			if (!this.network || this.loading) return

			const { nodes, edges } = this.network.body.data

			const node = useBaseStore().getNode(n.id)
			if (!node) return

			if (nodes.get(n.id)) {
				// node already in graph — update its visual properties
				// save/restore priorityEdges because parseNode calls
				// parseRouteStats which overwrites entries with edge
				// objects that are never added to the DataSet
				const saved = { ...this.priorityEdges }
				const result = this.parseNode(node)
				this.priorityEdges = saved
				nodes.update(result.node)
				return
			}

			// new node — add it with edges and stabilize
			const result = this.parseNode(node)
			nodes.add(result.node)
			edges.add(result.edges)

			// notify parent to fetch routes for this node so edges can be rendered
			this._routesFetchedFor.add(node.id)
			this.$emit('node-added', node)
			this.stabilizeGraph()
		},
		onNodeRemoved(n) {
			if (!this.network || this.loading) return

			const { nodes, edges } = this.network.body.data
			if (!nodes.get(n.id)) return

			const edgesToRemove = []
			edges.forEach((e) => {
				if (e.routeOf === n.id || e.from === n.id || e.to === n.id) {
					edgesToRemove.push(e.id)
				}
			})

			for (const eId of edgesToRemove) {
				const edge = edges.get(eId)
				if (edge) {
					const edgeId = this.getEdgeId(edge)
					if (this.priorityEdges[edgeId]?.id === eId) {
						delete this.priorityEdges[edgeId]
					}
				}
			}

			edges.remove(edgesToRemove)
			nodes.remove(n.id)

			// deselect removed node and un-hide others
			const idx = this.selectedNodes.indexOf(n.id)
			if (idx !== -1) {
				this.selectedNodes.splice(idx, 1)
				const params = { nodes: this.selectedNodes }
				this.network.setSelection(params)
				this.handleSelectNode(params)
			}

			this.$emit('node-removed', n)
			this.stabilizeGraph()
		},
		getEdgeId(edge) {
			return `${edge.from}-${edge.to}`
		},
		clearSelection() {
			if (this.network && !this.loading) {
				this.network.unselectAll()
				this.handleSelectNode({ nodes: [] })
			}
		},
		setSelection() {
			if (this.network && !this.loading) {
				const emptyFilters =
					this.nodesFilter.length === 0 &&
					this.locationsFilter.length === 0 &&
					!this.invertNodesFilter &&
					!this.invertLocationsFilter

				// check if all nodes are selected
				const all =
					this.filteredNodes.length === this.allNodes.length &&
					emptyFilters

				const params = {
					nodes: all ? [] : this.selectedNodes,
				}
				this.network.setSelection(params)
				this.handleSelectNode(params)
			}
		},
		paintGraph() {
			this.destroyNetwork()

			this.priorityEdges = {}
			this._routesFetchedFor = new Set()

			this.loading = true

			const { edges, nodes } = this.parseNodes()

			const container = this.content
			const data = {
				nodes,
				edges,
			}
			const options = {
				interaction: {
					// https://visjs.github.io/vis-network/docs/network/interaction.html#
					hover: true,
					navigationButtons: true,
					keyboard: true,
					multiselect: true,
					hideEdgesOnDrag: false,
					hideEdgesOnZoom: false,
					hideNodesOnDrag: false,
					hoverConnectedEdges: false,
					selectable: true,
					selectConnectedEdges: false,
					tooltipDelay: 1000,
					zoomSpeed: 1,
					zoomView: true,
				},
				nodes: {
					borderWidth: 2,
					widthConstraint: {
						maximum: 180,
					},
					// shadow: true,
				},
				edges: {
					width: 2,
					// shadow: true,
				},
				physics: {
					enabled: true,
					stabilization: {
						enabled: true,
						iterations: 50,
						updateInterval: 50,
						onlyDynamicEdges: false,
						fit: true,
					},
					barnesHut: {
						theta: 0.99,
						damping: 0.9,
						avoidOverlap: 0.15,
					},
				},
			}

			this.network = new Network(container, data, options)
			this.applyHealth()

			// event handlers
			// https://visjs.github.io/vis-network/docs/network/#Events
			this.network.once('stabilizationIterationsDone', () => {
				this.loading = false
				this.network.setOptions({ physics: false })
				this.setSelection()
			})

			this.network.on('click', this.handleClick.bind(this))

			this.network.on('hoverNode', this.handleHoverNode.bind(this))
			this.network.on('blurNode', this.handleBlurNode.bind(this))

			this.network.on('dragStart', this.handleDragStart.bind(this))
			this.network.on('dragEnd', this.handleDragEnd.bind(this))

			this.network.on('select', this.handleSelectNode.bind(this))
		},
		handleSelectNode(params, skipFit = false) {
			let { nodes: selectedNodes } = params

			const { edges, nodes } = this.network.body.data
			const repeaters = []

			const edgesToUpdate = []
			const nodesToUpdate = []

			// click on controller
			if (
				selectedNodes.length === 1 &&
				nodes.get(selectedNodes[0]).isControllerNode
			) {
				selectedNodes = []
			}

			// no selection: go back to the filtered overview, not all nodes
			if (
				selectedNodes.length === 0 &&
				(this.nodesFilter.length > 0 || this.locationsFilter.length > 0)
			) {
				selectedNodes = this.filteredNodes.map((n) => n.id)
				this.network.setSelection({ nodes: selectedNodes })
			}

			this.selectedNodes = selectedNodes

			const showAll = selectedNodes.length === 0

			// DataSet: https://visjs.github.io/vis-data/data/dataset.html
			edges.forEach((e) => {
				if (e.oneWay || e.neighbor) {
					const hidden = this.oneWayHidden(e, selectedNodes)
					if (hidden !== e.hidden)
						edgesToUpdate.push({ id: e.id, hidden })
					// its neighbor shows too, or vis drops the line
					if (!hidden) repeaters.push(e.from, e.to)
					return
				}
				const edgeId = this.getEdgeId(e)
				const shouldBeHidden =
					(showAll && this.priorityEdges[edgeId]?.id !== e.id) ||
					(selectedNodes.length > 0 &&
						!selectedNodes.includes(e.routeOf))

				let checkboxHide = false

				if (!showAll) {
					if (
						e.routeKind === RouteKind.Application &&
						!this.showApplicationRoutes
					) {
						checkboxHide = true
					} else if (
						e.routeKind >= ReturnRouteKind.PRIORITY &&
						!this.showReturnRoutes
					) {
						checkboxHide = true
					}
				}

				// weak hops keep their label in the overview, as the map's "!"
				const fontSize = showAll && !e.weakLevel ? 0 : 12

				if (shouldBeHidden !== e.hidden || fontSize !== e.font.size) {
					edgesToUpdate.push({
						id: e.id,
						hidden: shouldBeHidden || checkboxHide,
						font: {
							size: fontSize,
						},
					})
				}

				if (!shouldBeHidden) {
					repeaters.push(e.from)
					repeaters.push(e.to)
				}
			})

			edges.update(edgesToUpdate)

			nodes.forEach((n) => {
				const shouldBeHidden =
					selectedNodes.length > 0 &&
					!n.isControllerNode &&
					!selectedNodes.includes(n.id) &&
					!repeaters.includes(n.id)

				if (shouldBeHidden !== n.hidden) {
					nodesToUpdate.push({
						id: n.id,
						hidden: shouldBeHidden,
						color: n.color,
					})
				}
			})

			nodes.update(nodesToUpdate)

			if (!skipFit) {
				this.network.fit()
			}
		},
		/**
		 * Redraws what meshHealth judges across nodes: node borders and
		 * one-way lines, and the neighbor lines, which change with the same
		 * neighbor tables. Weak hops are judged per edge in parseRouteStats.
		 */
		applyHealth() {
			if (!this.network) return
			const { nodes } = this.network.body.data
			nodes.update(
				nodes.map((n) => ({
					id: n.id,
					...this.healthLook(n.id, n.baseColor),
				})),
			)
			// both run: no short-circuit
			const oneWayChanged = this.syncOneWay()
			const neighborsChanged = this.syncNeighbors()
			// a new line's far node must show, or vis drops the line, and a
			// dropped line's far node hides again: both decided by the selection
			if (
				(oneWayChanged || neighborsChanged) &&
				this.selectedNodes.length > 0
			) {
				this.handleSelectNode({ nodes: this.selectedNodes }, true)
			}
		},
		/**
		 * One gray edge per neighbor pair (neighborPairs) while "Show
		 * neighbors" is on, none otherwise. Like one-way lines, it shows in
		 * the overview or when it touches a selected node, but it takes part
		 * in the layout. Returns whether any edge was added or removed.
		 */
		syncNeighbors() {
			const { edges } = this.network.body.data
			const wanted = new Map(
				this.showNeighbors
					? neighborPairs(this.allNodes).map((p) => [
							`neighbor-${p.a}-${p.b}`,
							p,
						])
					: [],
			)
			const have = edges.getIds({ filter: (e) => e.neighbor })
			const gone = have.filter((id) => !wanted.has(id))
			edges.remove(gone)
			const byId = new Map(this.allNodes.map((n) => [n.id, n]))
			const name = (id) => labelOf(byId.get(id))
			const style = LINE_STYLES.neighbor
			// not the selection blue on hover or select
			const color = {
				color: style.color,
				highlight: style.color,
				hover: style.color,
				opacity: style.opacity,
			}
			const added = [...wanted]
				.filter(([id]) => !have.includes(id))
				.map(([id, p]) => {
					const edge = {
						id,
						from: p.a,
						to: p.b,
						neighbor: true,
						color,
						width: style.weight,
						physics: true,
						font: { size: 0 },
						title: `Neighbors: ${name(p.a)} and ${name(p.b)}`,
					}
					edge.hidden = this.oneWayHidden(edge, this.selectedNodes)
					return edge
				})
			edges.add(added)
			return gone.length > 0 || added.length > 0
		},
		/**
		 * One dotted edge per one-way neighbor entry, kept out of the layout.
		 * Returns whether any edge was added or removed.
		 */
		syncOneWay() {
			const { edges } = this.network.body.data
			const wanted = new Map(
				this.health.oneWay.map((w) => [`oneway-${w.from}-${w.to}`, w]),
			)
			const have = edges.getIds({ filter: (e) => e.oneWay })
			const gone = have.filter((id) => !wanted.has(id))
			edges.remove(gone)
			const byId = new Map(this.allNodes.map((n) => [n.id, n]))
			const name = (id) => labelOf(byId.get(id))
			const style = LINE_STYLES.oneWay
			const added = [...wanted]
				.filter(([id]) => !have.includes(id))
				.map(([id, w]) => {
					const edge = {
						id,
						from: w.from,
						to: w.to,
						oneWay: true,
						color: style.color,
						width: style.weight,
						dashes: style.dashArray.split(' ').map(Number),
						physics: false,
						font: { size: 0 },
						title: `One-way: ${name(w.from)} lists ${name(w.to)} as a neighbor, but not the other way round`,
					}
					edge.hidden = this.oneWayHidden(edge, this.selectedNodes)
					return edge
				})
			edges.add(added)
			return gone.length > 0 || added.length > 0
		},
		/**
		 * a one-way or neighbor line shows in the overview, or when it
		 * touches a selected node
		 */
		oneWayHidden(edge, selectedNodes) {
			return (
				selectedNodes.length > 0 &&
				!selectedNodes.includes(edge.from) &&
				!selectedNodes.includes(edge.to)
			)
		},
		/** node color options for its health flag: the level as a thick border */
		healthLook(id, background) {
			const flag = this.health.nodes.get(id)
			// selected nodes get a thicker border
			if (!flag) {
				return {
					color: background,
					borderWidth: 2,
					borderWidthSelected: 4,
				}
			}
			const c = { background, border: HEALTH_COLORS[flag.level] }
			return {
				color: { ...c, highlight: c, hover: c },
				borderWidth: 4,
				borderWidthSelected: 7,
			}
		},
		handleDragStart() {
			this.dragging = true
			this.network.setOptions({ physics: true })
		},
		handleDragEnd() {
			this.dragging = false
			this.stabilizeGraph()
		},
		handleHoverNode(params) {
			// show menu
			if (this.dragging) return
			const { node, event } = params

			const item = this.allNodes.find((n) => n.id === node)

			if (item) {
				this.hoverNodeTimeout = setTimeout(() => {
					this.hoverNode = item
					this.menuX = event.clientX + 5
					this.menuY = event.clientY + 5
					this.showMenu = true
					this.hoverNodeTimeout = null
				}, 1000)
			}
		},
		handleBlurNode() {
			if (this.hoverNodeTimeout) {
				clearTimeout(this.hoverNodeTimeout)
				this.hoverNodeTimeout = null
			} else {
				// hide menu
				this.showMenu = false
				this.hoverNode = null
			}
		},
		handleClick(params) {
			if (params.event) {
				params.event.preventDefault()
				// hit test, params.nodes is the filtered set on a background click
				const nodeId = this.network.getNodeAt(params.pointer.DOM)
				if (nodeId !== undefined) {
					const node = this.allNodes.find((n) => n.id === nodeId)
					this.$emit('node-click', node)
				} else {
					this.$emit('node-click', null)
				}
				// sync graph visibility when the 'select' event
				// doesn't fire (e.g. clicking an already-selected
				// node after drag). Skip when selection changed,
				// since the 'select' event handler already covers it.
				const clickedNodes = params.nodes || []
				const selectedSet = new Set(this.selectedNodes)
				const selectionUnchanged =
					clickedNodes.length === selectedSet.size &&
					clickedNodes.every((id) => selectedSet.has(id))
				if (selectionUnchanged) {
					this.handleSelectNode(params, true)
				}
			}
		},
		parseRouteStats(
			edges,
			controllerId,
			node,
			route,
			routeKind,
			forceShow = false,
		) {
			if (!route) {
				// unknown route; dead and failed nodes keep their color
				if (
					routeKind !== RouteKind.NLWR &&
					!node.failed &&
					node.available
				) {
					node.color = UNKNOWN_COLOR
				}
				return
			}

			const isReturn = routeKind >= 20

			// tells if this route should be shown in overview
			const showInOverview =
				forceShow || (routeKind !== RouteKind.NLWR && !isReturn)

			const { repeaters, repeaterRSSI, rssi, routeFailedBetween } = route

			let { protocolDataRate } = route

			if (route.routeSpeed) {
				protocolDataRate = route.routeSpeed
			}

			if (routeFailedBetween) {
				const edge = {
					id: uuid(),
					from: routeFailedBetween[0],
					to: routeFailedBetween[1],
					color: rateColor(ProtocolDataRate.ZWave_9k6),
					width: 1,
					label: 'Failed ❌',
					font: { align: 'top', size: 0 },
					dashes: [2, 2],
					hidden: true,
					routeOf: node.id, // used to know this edge needs to be shown when highlighting a node
					physics: true,
				}

				edges.push(edge)
			}

			const sourceNodeId = isReturn ? node.id : controllerId
			const destinationNodeId = isReturn ? controllerId : node.id

			for (let i = 0; i <= repeaters.length; i++) {
				const repeater = repeaters[i]
				const prevRepeater = repeaters[i - 1] || sourceNodeId

				const from = prevRepeater
				const to = repeater || destinationNodeId

				const edgeRssi = i === 0 ? rssi : repeaterRSSI?.[i - 1]

				const hopRssi = toRssi(edgeRssi)
				// judged on this route's own reading with the floorplan's
				// hopLevel (meshHealth keeps a link's worst); return and
				// application routes carry no reading
				const weakLevel =
					routeKind === RouteKind.LWR || routeKind === RouteKind.NLWR
						? hopLevel(hopRssi)
						: null
				// as the floorplan labels its lines
				const label = (weakLevel ? '! ' : '') + rssiLabel(hopRssi)

				const edgeId = this.getEdgeId({ from, to })

				const starArrow = {
					enabled: true,
					type: 'image',
					// don't use path here, seems vis-network doens't respect X-External-Path header causing 404 on HA Addon (issue https://github.com/zwave-js/zwave-js-ui/issues/3492)
					src: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNyIgaGVpZ2h0PSIxNSIgdmlld0JveD0iLTEgLTEgMTcgMTYiPgogIDxwYXRoIGQ9Im03LjUgMCAyLjI0IDQuNiA1IC43NS0zLjYyIDMuNTkuODYgNS4wNi00LjQ4LTIuNEwzLjAyIDE0bC44Ni01LjA2TC4yNiA1LjM1bDUtLjc0Wm0wIDAiIHN0eWxlPSJzdHJva2U6IzAwMDtmaWxsLXJ1bGU6bm9uemVybztmaWxsOiNmZmM5MDE7ZmlsbC1vcGFjaXR5OjEiLz4KPC9zdmc+',
					scaleFactor: 1,
				}

				let width, dashes, arrows

				switch (routeKind) {
					case RouteKind.NLWR:
						width = 1
						dashes = [5, 5]
						break
					case RouteKind.LWR:
						width = 4
						dashes = false
						break
					case RouteKind.Application:
						width = 4
						dashes = false
						arrows = {
							middle: starArrow,
						}
						break
					case ReturnRouteKind.PRIORITY:
						width = 2
						dashes = [5, 10]
						arrows = {
							to: {
								enabled: true,
								scaleFactor: 1,
							},
							middle: starArrow,
						}
						break
					case ReturnRouteKind.CUSTOM:
						width = 1
						dashes = [5, 10]
						arrows = {
							to: {
								enabled: true,
								scaleFactor: 1,
							},
						}
						break
					default:
						width = 1
						dashes = [5, 5]
				}

				// create the edge
				// https://visjs.github.io/vis-network/docs/network/edges.html
				const edge = {
					id: uuid(),
					from,
					to,
					color: rateColor(protocolDataRate),
					width,
					layer: i + 1,
					label,
					weakLevel,
					font: {
						align: 'top',
						size: weakLevel && showInOverview ? 12 : 0,
						vadjust: routeKind === RouteKind.Application ? -5 : 0,
						// weak hop: a chip in its health color; healthy undoes it (updates merge font)
						...(weakLevel
							? {
									color: HEALTH_CHIP_TEXT,
									background: HEALTH_COLORS[weakLevel],
									strokeWidth: 0,
								}
							: {
									color: EDGE_FONT_COLOR,
									background: EDGE_FONT_BACKGROUND,
									strokeWidth: EDGE_FONT_STROKE,
								}),
					}, //  multi: 'html'
					// arrows: 'to from',
					dashes,
					arrows,
					hidden: !showInOverview,
					routeOf: node.id, // used to know this edge needs to be shown when highlighting a node
					physics: true,
					routeKind,
					protocolDataRate,
				}

				edges.push(edge)

				if (showInOverview) {
					if (!node.failed && node.available) {
						node.color = hopColor(repeaters.length + 1)
					}

					// only draw the edge with higher data rate
					if (this.priorityEdges[edgeId]) {
						if (
							this.priorityEdges[edgeId].protocolDataRate >=
							protocolDataRate
						) {
							edge.hidden = true
						} else {
							this.priorityEdges[edgeId].hidden = true
							this.priorityEdges[edgeId] = edge
						}
					} else {
						this.priorityEdges[edgeId] = edge
					}
				}
			}
		},
		parseNodes() {
			const result = {
				edges: [],
				nodes: [],
			}

			for (const node of this.allNodes) {
				const { node: entity } = this.parseNode(node, result.edges)
				result.nodes.push(entity)
			}

			return result
		},
		parseNode(node, edges = []) {
			const hubNode = this.controllerNode?.id ?? 1

			const id = node.id

			let batlev = node.minBatteryLevel

			// create node
			// https://visjs.github.io/vis-network/docs/network/nodes.html
			const entity = {
				id: id,
				hidden: false,
				// same as the floorplan map, so a node has one label
				label: labelOf(node),
				neighbors: node.neighbors,
				battery_level: batlev,
				group: node.loc,
				failed: node.failed,
				available: node.available,
				font: { color: this.fontColor },
				forwards:
					node.isControllerNode ||
					(node.ready && !node.failed && node.isListening),
			}

			if (id === hubNode) {
				entity.shape = 'star'
				entity.isControllerNode = true
				entity.color = CONTROLLER_COLOR
			} else if (node.isListening) {
				entity.shape = 'hexagon'
			} else {
				entity.shape = 'square'
			}

			if (node.failed) {
				entity.group = 'Failed'
				entity.color = DEAD_COLOR
			}

			if (!node.available) {
				entity.group = 'Dead'
				entity.color = DEAD_COLOR
			}

			if (hubNode === id) {
				entity.label = 'Controller'
			} else {
				// parse application route
				this.parseRouteStats(
					edges,
					hubNode,
					entity,
					node.applicationRoute,
					RouteKind.Application,
				)

				// parse node LWR (last working route) https://zwave-js.github.io/node-zwave-js/#/api/node?id=quotstatistics-updatedquot
				this.parseRouteStats(
					edges,
					hubNode,
					entity,
					node.statistics?.lwr,
					RouteKind.LWR,
				)

				// parse node NLWR (next to last working route)
				this.parseRouteStats(
					edges,
					hubNode,
					entity,
					node.statistics?.nlwr,
					RouteKind.NLWR,
					!node.statistics?.lwr,
				)

				if (node.customSUCReturnRoutes) {
					for (const r of node.customSUCReturnRoutes) {
						this.parseRouteStats(
							edges,
							hubNode,
							entity,
							r,
							ReturnRouteKind.CUSTOM,
						)
					}
				}

				if (node.prioritySUCReturnRoute) {
					this.parseRouteStats(
						edges,
						hubNode,
						entity,
						node.prioritySUCReturnRoute,
						ReturnRouteKind.PRIORITY,
					)
				}
			}

			// applyHealth redraws the border from it when health changes
			entity.baseColor = entity.color
			Object.assign(entity, this.healthLook(id, entity.color))

			return { node: entity, edges }
		},
	},
}
</script>
