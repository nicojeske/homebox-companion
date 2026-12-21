<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { LocationPage } from '$lib/api/locations';

	export interface LocationSettingsProps {
		open: boolean;
		/** The page's `location` (id, name, description, path from the Room down to itself). */
		location: LocationPage['location'];
		/** A write succeeded: the page reloads. The sheet refreshes the tree and Search itself. */
		onchanged: () => Promise<void> | void;
		/** Slot for the Catch-all switch (#131), between Inside and the danger zone. */
		catchall?: Snippet;
		/** Slot for the Delete section (#130), last in the sheet. */
		danger?: Snippet;
	}
</script>

<script lang="ts">
	import { ChevronRight } from 'lucide-svelte';
	import { locations } from '$lib/api/locations';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import Sheet from '$lib/components/Sheet.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import { searchState } from '$lib/search/searchState.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { undoableToast } from '$lib/services/undoableToast';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { errorMessage } from '$lib/utils/errorMessage';
	import type { LocationUpdateRequest } from '$lib/types';

	/**
	 * The location's settings sheet (spec #43, the gear): Name and Description edit in place and
	 * save on Enter or on leaving the field; Inside shows the parent path and opens the picker
	 * (this location and everything under it left out, Top level offered). Rename and move show a
	 * toast with Undo. Every write goes through `PATCH /api/locations/{id}` (the server refuses a
	 * bad move with 409, shown as a toast). The `catchall` and `danger` snippets are slots for
	 * later sections; nothing shows while they are not given.
	 */
	let {
		open = $bindable(),
		location,
		onchanged,
		catchall,
		danger,
	}: LocationSettingsProps = $props();

	let name = $state('');
	let description = $state('');
	// What is saved, so a blur right after Enter does not write twice.
	let savedName = '';
	let savedDescription = '';
	let pickerOpen = $state(false);
	let busy = $state(false);
	let wasOpen = false;

	const ancestors = $derived(location.path.slice(0, -1));
	const parentId = $derived(ancestors.at(-1)?.id ?? null);
	const insidePath = $derived(ancestors.map((p) => p.name).join(' / '));

	$effect(() => {
		const { name: n, description: d } = location;
		if (open && !wasOpen) {
			name = savedName = n;
			description = savedDescription = d ?? '';
		} else if (open) {
			// The page reloaded after a write (or an Undo): follow it.
			savedName = n;
			savedDescription = d ?? '';
			name = n;
			description = d ?? '';
		}
		wasOpen = open;
	});

	async function write(changes: LocationUpdateRequest): Promise<boolean> {
		try {
			await locations.update(location.id, changes);
		} catch (err) {
			showToast(errorMessage(err, 'Could not save'), 'error');
			return false;
		}
		await refresh();
		return true;
	}

	async function refresh(): Promise<void> {
		await Promise.allSettled([locationNavigator.loadTree(), onchanged()]);
		// eslint-disable-next-line no-restricted-syntax -- a location write, not an item write: Search's paths change
		searchState.revalidate();
	}

	async function undoWith(changes: LocationUpdateRequest): Promise<void> {
		await locations.update(location.id, changes);
		await refresh();
	}

	async function saveName(): Promise<void> {
		const next = name.trim();
		if (next === savedName || busy) {
			if (!next) name = savedName;
			return;
		}
		if (!next) {
			showToast('A location needs a name', 'error');
			name = savedName;
			return;
		}
		const previous = savedName;
		busy = true;
		const ok = await write({ name: next });
		busy = false;
		if (!ok) return;
		savedName = next;
		undoableToast(`Renamed to ${next}`, {
			run: () => undoWith({ name: previous }),
			undone: `Undone: renamed back to ${previous}`,
		});
	}

	async function saveDescription(): Promise<void> {
		const next = description.trim();
		if (next === savedDescription || busy) return;
		busy = true;
		const ok = await write({ description: next });
		busy = false;
		if (!ok) return;
		savedDescription = next;
		showToast('Description saved', 'success');
	}

	async function moveTo(newParent: string | null): Promise<boolean> {
		if (busy) return false;
		const previous = parentId;
		busy = true;
		const ok = await write({ parent_id: newParent });
		busy = false;
		if (!ok) return false;
		const where = newParent === null ? null : (locationStore.pathOf(newParent) ?? 'the new place');
		undoableToast(where === null ? 'Moved to top level' : `Moved into ${where}`, {
			run: () => undoWith({ parent_id: previous }),
			undone: 'Undone: moved back',
		});
		return true;
	}

	function enter(save: () => Promise<void>) {
		return (e: KeyboardEvent) => {
			if (e.key === 'Enter') {
				e.preventDefault();
				void save();
			}
		};
	}
</script>

<Sheet bind:open title="Location settings">
	<div class="space-y-lg">
		<div class="space-y-xs">
			<label for="location-name" class="block text-label font-bold">Name</label>
			<input
				id="location-name"
				class="input"
				type="text"
				bind:value={name}
				onkeydown={enter(saveName)}
				onblur={() => void saveName()}
			/>
		</div>

		<div class="space-y-xs">
			<label for="location-description" class="block text-label font-bold">Description</label>
			<input
				id="location-description"
				class="input"
				type="text"
				bind:value={description}
				onkeydown={enter(saveDescription)}
				onblur={() => void saveDescription()}
			/>
		</div>

		<div class="space-y-xs">
			<span class="block text-label font-bold">Inside</span>
			<button
				type="button"
				class="input flex min-h-button-primary items-center justify-between gap-md text-left {FOCUS_RING}"
				aria-label="Inside: {insidePath || 'Top level'}"
				onclick={() => (pickerOpen = true)}
			>
				<span class="min-w-0 break-words">{insidePath || 'Top level'}</span>
				<ChevronRight size={16} class="shrink-0 text-ink-pencil" aria-hidden="true" />
			</button>
		</div>

		{@render catchall?.()}
		{@render danger?.()}
	</div>
</Sheet>

<LocationPickerSheet
	bind:open={pickerOpen}
	excludeId={location.id}
	currentId={parentId}
	herePickable={false}
	allowCreate
	title="Inside"
	fieldLabel="Inside"
	taskLabel="Choosing"
	itemName=""
	{busy}
	onpick={(id) => moveTo(id)}
	ontoplevel={() => moveTo(null)}
/>
