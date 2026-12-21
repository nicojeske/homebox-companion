<script lang="ts">
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';

	/**
	 * The sheet that changes the Move task's Destination. For now it has the Location tab only,
	 * the location picker (type-ahead, + New location). #137 turns it into three tabs (Location,
	 * Lend to, Gone) around this same body; the picker registers its own scan task while open, so
	 * a location scan in the sheet picks too.
	 */
	interface Props {
		open: boolean;
		/** The current Destination's location, shown as "here". */
		currentId: string | null;
		onpick: (locationId: string) => Promise<boolean>;
	}

	let { open = $bindable(), currentId, onpick }: Props = $props();
</script>

<LocationPickerSheet
	bind:open
	itemName=""
	{currentId}
	herePickable
	title="Scanned items go to"
	fieldLabel="Location"
	taskLabel="Choosing a destination"
	{onpick}
/>
