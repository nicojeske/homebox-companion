<script lang="ts">
	/**
	 * The Catch-all location switch of the settings sheet (spec #43): "Things here still need a real
	 * home". The only place the flag is set; `PATCH /api/locations/{id}` with `catch_all`. A failure
	 * is toasted and the switch goes back to the saved state.
	 */
	import { locations } from '$lib/api/locations';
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

	async function change(event: Event & { currentTarget: HTMLInputElement }): Promise<void> {
		const box = event.currentTarget;
		const next = box.checked;
		busy = true;
		try {
			await locations.update(locationId, { catch_all: next });
		} catch (err) {
			box.checked = catchAll;
			showToast(errorMessage(err, 'Could not save'), 'error');
			return;
		} finally {
			busy = false;
		}
		await onchanged();
	}
</script>

<div class="space-y-xs">
	<label class="flex min-h-touch cursor-pointer items-center gap-md">
		<input
			type="checkbox"
			role="switch"
			class="h-5 w-5 shrink-0"
			checked={catchAll}
			disabled={busy}
			onchange={change}
		/>
		<span class="min-w-0 flex-1">
			<span class="block text-label font-bold">Catch-all location</span>
			<span class="block text-label text-ink-faded">Things here still need a real home</span>
		</span>
	</label>
</div>
