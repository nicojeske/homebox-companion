<script lang="ts">
	import { Trash2 } from 'lucide-svelte';
	import { locations, type LocationPage } from '$lib/api/locations';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import { searchState } from '$lib/search/searchState.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { errorMessage } from '$lib/utils/errorMessage';

	/**
	 * Delete this location (spec #43), the last section of the settings sheet. Three states from
	 * the page data: empty (Delete, with a confirm), only gone items and no sub-locations (move
	 * them to the parent, or for a Room to a place picked, then delete), otherwise disabled with
	 * the counts. The server enforces all of it; a 409 is shown and the page is re-read. No Undo.
	 */
	interface Props {
		location: LocationPage['location'];
		counts: LocationPage['counts'];
		/** Direct sub-locations. */
		subLocationCount: number;
		/** The page's data may be stale (a refusal): re-read it. */
		onchanged: () => Promise<void> | void;
		/** Deleted: `parentId` is the parent to land on, null for a Room. */
		ondeleted: (parentId: string | null) => void;
	}

	let { location, counts, subLocationCount, onchanged, ondeleted }: Props = $props();

	let confirming = $state(false);
	let picking = $state(false);
	let busy = $state(false);

	const parent = $derived(location.path.at(-2) ?? null);
	const total = $derived(counts.items + counts.gone);
	const mode = $derived(
		total === 0 && subLocationCount === 0
			? 'empty'
			: counts.items === 0 && subLocationCount === 0
				? 'gone'
				: 'blocked'
	);
	const goneText = $derived(`${counts.gone} gone ${counts.gone === 1 ? 'item' : 'items'}`);
	const blockedText = $derived(
		`Delete: only when empty (${total} ${total === 1 ? 'item' : 'items'}, ` +
			`${subLocationCount} ${subLocationCount === 1 ? 'sub-location' : 'sub-locations'})`
	);

	async function run(moveGoneTo?: string): Promise<boolean> {
		if (busy) return false;
		busy = true;
		try {
			await locations.remove(location.id, moveGoneTo);
		} catch (err) {
			showToast(errorMessage(err, 'Could not delete the location'), 'error');
			await Promise.resolve(onchanged());
			return false;
		} finally {
			busy = false;
		}
		await locationNavigator.loadTree();
		// eslint-disable-next-line no-restricted-syntax -- a location write, not an item write: Search's places change
		searchState.revalidate();
		showToast(`Deleted ${location.name}`, 'success');
		ondeleted(parent?.id ?? null);
		return true;
	}

	async function confirm(): Promise<void> {
		const ok = await run(mode === 'gone' ? parent?.id : undefined);
		if (!ok) confirming = false;
	}
</script>

<div class="space-y-xs">
	{#if mode === 'blocked'}
		<Button full variant="danger" disabled>{blockedText}</Button>
	{:else if mode === 'empty'}
		<Button full variant="danger" onclick={() => (confirming = true)}>
			<Trash2 size={16} />
			Delete
		</Button>
	{:else if parent}
		<Button full variant="danger" onclick={() => (confirming = true)}>
			<Trash2 size={16} />
			Move {goneText} to {parent.name} and delete
		</Button>
	{:else}
		<Button full variant="danger" onclick={() => (picking = true)}>
			<Trash2 size={16} />
			Move {goneText} and delete...
		</Button>
	{/if}
</div>

<ConfirmDialog
	open={confirming}
	title="Delete {location.name}?"
	message={mode === 'gone'
		? `Its ${goneText} move to ${parent?.name} and stay gone, then ${location.name} is deleted.`
		: "It's empty."}
	confirmLabel={mode === 'gone' ? 'Move and delete' : 'Delete location'}
	danger
	onConfirm={() => void confirm()}
	onCancel={() => (confirming = false)}
/>

<LocationPickerSheet
	bind:open={picking}
	excludeId={location.id}
	herePickable={false}
	title="Move {goneText} to"
	fieldLabel="Move to"
	taskLabel="Choosing"
	itemName="then {location.name} is deleted"
	{busy}
	onpick={run}
/>
