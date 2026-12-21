<script lang="ts" generics="T extends { id: string }">
	/**
	 * The sheets the bulk actions open before the runner takes over (spec #44), for the screen's
	 * `BulkActions` controller. Mount once beside the screen's list; each action's sheet joins here.
	 */
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import type { BulkActions } from '$lib/selection/bulkActions.svelte';
	import type { Selection } from '$lib/selection/selection.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';

	interface Props {
		bulk: BulkActions<T>;
		selection: Selection<T>;
	}

	let { bulk, selection }: Props = $props();

	const itemName = $derived(`${selection.count} ${selection.count === 1 ? 'item' : 'items'}`);
</script>

<LocationPickerSheet
	bind:open={bulk.movePicking}
	{itemName}
	onpick={async (locationId) => {
		const name =
			locationStore.flatList.find((f) => f.location.id === locationId)?.location.name ??
			'the location';
		bulk.proposeMove({ id: locationId, name });
		return true;
	}}
/>
