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
	let retained = null

	watch(
		nodeId,
		(id) => {
			if (retained != null) store.releaseNodeDetail(retained)
			retained = id
			if (id != null) store.retainNodeDetail(id)
		},
		{ immediate: true },
	)
	onBeforeUnmount(() => {
		if (retained != null) store.releaseNodeDetail(retained)
	})

	const state = computed(() => store.nodeDetail.get(nodeId.value))
	// a loaded detail stays on screen while a newer copy loads
	const ready = computed(
		() => state.value === 'loaded' || state.value === 'refreshing',
	)
	const error = computed(() => state.value === 'error')

	return reactive({
		ready,
		error,
		loading: computed(
			() => nodeId.value != null && !ready.value && !error.value,
		),
		retry() {
			void store.ensureNodesDetail([nodeId.value])
		},
	})
}
