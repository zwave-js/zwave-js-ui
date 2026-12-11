import { computed, onBeforeUnmount, reactive, watch } from 'vue'
import useBaseStore from '../stores/base.js'

/**
 * Keeps the detail (values, groups, ...) of the node with the id that
 * `getNodeId` returns loaded while the calling component is mounted.
 * A null id loads nothing.
 */
export default function useNodeDetail(getNodeId) {
	const store = useBaseStore()
	const nodeId = computed(getNodeId)

	watch(
		nodeId,
		(id, oldId) => {
			if (oldId != null) store.releaseNodeDetail(oldId)
			if (id != null) store.retainNodeDetail(id)
		},
		{ immediate: true },
	)
	onBeforeUnmount(() => {
		if (nodeId.value != null) store.releaseNodeDetail(nodeId.value)
	})

	const state = computed(() => store.nodeDetail.get(nodeId.value))

	return reactive({
		// a loaded detail stays on screen while a newer copy loads
		ready: computed(
			() => state.value === 'loaded' || state.value === 'refreshing',
		),
		error: computed(() => state.value === 'error'),
		retry() {
			store.ensureNodesDetail([nodeId.value]).catch(() => {})
		},
	})
}
