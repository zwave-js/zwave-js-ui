<template>
	<div>
		<slot v-if="detail.ready" />
		<div v-else class="d-flex flex-grow-1 align-center justify-center pa-8">
			<template v-if="detail.error">
				<span class="text-error mr-4">Could not load node details</span>
				<v-btn
					color="primary"
					variant="outlined"
					@click="detail.retry()"
				>
					Retry
				</v-btn>
			</template>
			<v-progress-circular v-else indeterminate color="primary" />
		</div>
	</div>
</template>

<script>
import useNodeDetail from '@/lib/useNodeDetail.js'

/** Shows its content once the node detail (values, groups, ...) is loaded */
export default {
	props: {
		nodeId: {
			type: Number,
			required: true,
		},
	},
	setup(props) {
		return { detail: useNodeDetail(() => props.nodeId) }
	},
}
</script>
