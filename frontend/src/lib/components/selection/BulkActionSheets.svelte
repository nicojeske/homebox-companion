<script lang="ts" generics="T extends { id: string }">
	/**
	 * The sheets the bulk actions open before the runner takes over (spec #44), for the screen's
	 * `BulkActions` controller. Mount once beside the screen's list; each action's sheet joins here.
	 */
	import BulkDeleteSheet from '$lib/components/state-sheets/BulkDeleteSheet.svelte';
	import GoneSheet from '$lib/components/state-sheets/GoneSheet.svelte';
	import AddTagSheet from '$lib/components/state-sheets/AddTagSheet.svelte';
	import RemoveTagSheet from '$lib/components/state-sheets/RemoveTagSheet.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import {
		addTagSpec,
		deleteSpec,
		goneSpec,
		removeTagSpec,
		tagsOn,
	} from '$lib/services/bulkActions';
	import type { BulkActions } from '$lib/selection/bulkActions.svelte';
	import type { Selection } from '$lib/selection/selection.svelte';
	import { bulkRunner } from '$lib/services/bulkRunner.svelte';
	import { isTagged } from '$lib/utils/assetId';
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

<AddTagSheet
	bind:open={bulk.addTagPicking}
	{itemName}
	onpick={(tag) => {
		bulk.propose(addTagSpec(tag));
		return true;
	}}
/>

<RemoveTagSheet
	bind:open={bulk.removeTagPicking}
	{itemName}
	tags={tagsOn(bulk.targets)}
	onpick={(tag) => bulk.propose(removeTagSpec(tag))}
/>

<BulkDeleteSheet
	bind:open={bulk.deleting}
	names={bulk.targets.map((t) => t.name)}
	taggedCount={bulk.targets.filter((t) => isTagged(t.assetId)).length}
	onmarkgone={() => (bulk.goneOpen = true)}
	ondelete={() => {
		bulk.propose(deleteSpec());
		void bulkRunner.confirm();
	}}
/>

<GoneSheet
	bind:open={bulk.goneOpen}
	{itemName}
	withPrice={false}
	ongone={async (input) => {
		bulk.propose(goneSpec(input));
		return true;
	}}
/>
