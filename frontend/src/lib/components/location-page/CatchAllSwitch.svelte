<script lang="ts">
	/**
	 * The Catch-all location switch of the settings sheet (spec #43): "Things here still need a real
	 * home". The only place the flag is set; `PATCH /api/locations/{id}` with `catch_all`. A failure
	 * is toasted and the switch goes back to the saved state.
	 */
	import { locations } from '$lib/api/locations';
	import ItemGridSwitch from './ItemGridSwitch.svelte';
	import { errorMessage } from '$lib/utils/errorMessage';
	import { showToast } from '$lib/stores/ui.svelte';

	interface Props {
		locationId: string;
		/** The saved flag (from the page). */
		catchAll: boolean;
		/** The flag was saved: the page reloads. */
		onchanged: () => Promise<void> | void;
	}

	let { locationId, catchAll, onchanged }: Props = $props();

	let busy = $state(false);

	async function change(next: boolean): Promise<void> {
		if (busy) return;
		busy = true;
		try {
			await locations.update(locationId, { catch_all: next });
		} catch (err) {
			// The switch shows the saved flag (a prop), so it is already back.
			showToast(errorMessage(err, 'Could not save'), 'error');
			return;
		} finally {
			busy = false;
		}
		await onchanged();
	}
</script>

<ItemGridSwitch
	label="Catch-all location"
	hint="Things here still need a real home"
	checked={catchAll}
	onchange={change}
/>
