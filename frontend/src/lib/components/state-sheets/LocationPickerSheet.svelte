<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { Check, ChevronRight, Plus, QrCode } from 'lucide-svelte';
	import { entities } from '$lib/api/entities';
	import { locations } from '$lib/api/locations';
	import Button from '$lib/components/Button.svelte';
	import LocationPickerSheet from './LocationPickerSheet.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { loadPickedPlaces, recordPickedPlace } from '$lib/locations/pickedPlaces';
	import { tellScan } from '$lib/scan/camera/cameraResult.svelte';
	import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
	import { locationFromCode } from '$lib/scan/locationTask';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { spacing } from '$lib/theme/tokens.js';
	import { pickerRows, recentRows, type PickerRow } from '$lib/utils/locationPicker';

	/**
	 * The location picker (spec #40, Move): the location tree with type-ahead, in a sheet. Picking
	 * a row calls `onpick`; true closes the sheet and records the place for the Recent group on top
	 * of the list (spec #192). On touch devices, while it is open it holds the
	 * scans as a task ("Moving"): a location tag, label or asset ID tag picks that location, any
	 * other code gets the router's warning with Open. The camera button beside the search opens the
	 * full-screen camera above the sheet (the tab bar's Scan button is under it), reading into the
	 * task. Standalone: the item page's Move chip, and later bulk Move.
	 */
	interface Props {
		open: boolean;
		/** The item's name (or a summary such as "3 items"), shown under the title. */
		itemName: string;
		/** The location the item is in: shown as "here", and not pickable unless `herePickable`. */
		currentId?: string | null;
		/**
		 * "here" can be picked too: a lent or gone item moved to where it is ends the loan or comes
		 * back (the server's Move does that).
		 */
		herePickable?: boolean;
		/** Move to this location; resolves true when it was done. */
		onpick: (locationId: string) => Promise<boolean>;
		/** A move is running. */
		busy?: boolean;
		/** Search's Location filter uses the sheet as is, in these words. */
		title?: string;
		fieldLabel?: string;
		/** The scan task's label (the touch banner), "Moving" by default. */
		taskLabel?: string;
		/**
		 * Offers "+ New location "text"" as the last row while something is typed; creating picks
		 * the new location as if it had been chosen. Off for Search's Location filter.
		 */
		allowCreate?: boolean;
		/** Leave out this location and everything inside it (a location's own Inside picker). */
		excludeId?: string | null;
		/**
		 * Leave out the Catch-all locations and everything in them (Cleanup's Move: an item moved
		 * there is still In a catch-all), and turn down a scanned code of one.
		 */
		excludeCatchAll?: boolean;
		/**
		 * Offers a first row "Top level"; choosing it calls this instead of `onpick`, resolving
		 * true when it was done.
		 */
		ontoplevel?: () => Promise<boolean>;
		/** Rendered above the body (the Move task's Location / Lend to / Gone tabs). */
		tabs?: Snippet;
		/** Rendered under the locations while something is typed (the Move task finds items too). */
		matches?: Snippet<[string]>;
		/** Replaces the picker body while set (another tab's form); the sheet and its scan task stay. */
		alternate?: Snippet;
	}

	let {
		open = $bindable(),
		itemName,
		currentId = null,
		herePickable = false,
		onpick,
		busy = false,
		title = 'Move',
		fieldLabel = 'Move to',
		taskLabel = 'Moving',
		allowCreate = true,
		excludeId = null,
		excludeCatchAll = false,
		ontoplevel,
		tabs,
		matches,
		alternate,
	}: Props = $props();

	let query = $state('');
	// The + New location form: while set, it replaces the list.
	let creating = $state(false);
	let newName = $state('');
	let insideId = $state<string | null>(null);
	let insideOpen = $state(false);
	let saving = $state(false);
	const insidePath = $derived(insideId ? (locationStore.pathOf(insideId) ?? '') : '');
	const canCreate = $derived(allowCreate && query.trim() !== '');
	// The flagged locations and what is inside them, from the Search index (the tree has no flag).
	let flagged = $state<ReadonlySet<string>>(new Set());
	const rows = $derived(pickerRows(locationStore.flatList, query, currentId, excludeId, flagged));
	// The picked places as they were when the sheet opened; hidden once something is typed.
	let picked = $state<string[]>([]);
	const recent = $derived(query.trim() ? [] : recentRows(picked, rows, { herePickable }));
	const recentId = `picker-recent-${Math.random().toString(36).slice(2, 9)}`;

	// The tree is loaded once per session; open the sheet with a reset search.
	$effect(() => {
		if (!open) return;
		query = '';
		creating = false;
		picked = loadPickedPlaces();
		if (locationStore.flatList.length === 0) void locationNavigator.loadTree();
		if (excludeCatchAll) void loadFlagged();
	});

	async function loadFlagged(): Promise<void> {
		try {
			const { locations: all } = await locations.overview();
			const roots = new Set(all.filter((l) => l.catchAll).map((l) => l.id));
			flagged = new Set(all.filter((l) => l.path.some((s) => roots.has(s.id))).map((l) => l.id));
		} catch {
			// The server refuses a Move to a catch-all by showing it as one; the list stays whole.
		}
	}

	function startCreate(): void {
		newName = query.trim();
		// Inside the selected location, unless the picker leaves that one out.
		const offered = pickerRows(locationStore.flatList, '', currentId, excludeId, flagged);
		insideId = offered.some((row) => row.id === currentId) ? currentId : null;
		creating = true;
	}

	async function create(): Promise<void> {
		const name = newName.trim();
		if (!name || saving || busy) return;
		saving = true;
		try {
			const made = await locations.create({ name, parent_id: insideId });
			// Callers read the new location's path from the tree: reload it before picking.
			await locationNavigator.loadTree();
			creating = false;
			await pick(made.id);
		} catch {
			showToast('Could not create the location', 'error');
		} finally {
			saving = false;
		}
	}

	async function pickTop(): Promise<void> {
		if (busy || !ontoplevel) return;
		if (await ontoplevel()) open = false;
	}

	async function pick(locationId: string): Promise<void> {
		if (busy) return;
		await choose(locationId);
	}

	/** A row or a scan chose this place. */
	async function choose(locationId: string): Promise<boolean> {
		const done = await onpick(locationId);
		if (done) {
			recordPickedPlace(locationId);
			open = false;
		}
		return done;
	}

	// While open on a touch device the sheet holds the scans; never after it closed (a task left
	// registered would swallow every later scan).
	$effect(() => {
		if (!open || !device.isTouch) return;
		// registerTask reads and writes the router's task list: not this effect's business.
		return untrack(() =>
			scanRouter.registerTask({
				label: taskLabel,
				handles: ['location', 'entity', 'asset'],
				done: () => (open = false),
				onCode: async (code) => {
					const found = await locationFromCode(code, entities);
					if ('notForTask' in found) return found;
					if (busy) return false;
					if (flagged.has(found.locationId)) {
						tellScan('That is a catch-all location. Pick another.', 'warning');
						return false;
					}
					if (found.locationId === currentId && !herePickable) {
						tellScan(`${itemName} is already there`, 'warning');
						return false;
					}
					return choose(found.locationId);
				},
			})
		);
	});
</script>

{#snippet placeRow(row: PickerRow, indented: boolean)}
	<li>
		<button
			type="button"
			class="flex min-h-touch w-full items-center gap-sm px-md py-sm text-left hover:bg-oak-raised disabled:opacity-60 {FOCUS_RING}"
			style:padding-left={indented
				? `calc(${spacing.md} + ${row.depth} * ${spacing.lg})`
				: undefined}
			disabled={(row.here && !herePickable) || busy}
			onclick={() => void pick(row.id)}
		>
			<span class="min-w-0 flex-1">
				<span class="block truncate text-body font-bold">{row.name}</span>
				{#if !indented && row.parentPath}
					<span class="block truncate text-label text-ink-faded">{row.parentPath}</span>
				{/if}
			</span>
			{#if row.here}
				<span class="inline-flex items-center gap-xs text-label text-ink-faded">
					<Check size={14} aria-hidden="true" /> here
				</span>
			{/if}
		</button>
	</li>
{/snippet}

<Sheet bind:open {title} focusSheet={device.isTouch} fixedHeight>
	<div class="space-y-md">
		{@render tabs?.()}
		{#if itemName}<p class="text-label text-ink-faded">{itemName}</p>{/if}
		{#if alternate}
			{@render alternate()}
		{:else if creating}
			<div class="space-y-xs">
				<label for="new-location-name" class="block text-label font-bold">Name</label>
				<input id="new-location-name" class="input" autocomplete="off" bind:value={newName} />
			</div>
			<div class="space-y-xs">
				<span class="block text-label font-bold">Inside</span>
				<button
					type="button"
					aria-label="Inside: {insidePath || 'Top level'}"
					class="flex min-h-touch w-full items-center gap-sm rounded-control border border-card-edge bg-oak-raised px-md py-sm text-left {FOCUS_RING}"
					onclick={() => (insideOpen = true)}
				>
					<span class="min-w-0 flex-1 truncate font-record text-typed-entry text-ink"
						>{insidePath || 'Top level'}</span
					>
					<ChevronRight size={16} class="shrink-0 text-ink-pencil" aria-hidden="true" />
				</button>
			</div>
			<div class="flex gap-sm">
				<Button variant="secondary" onclick={() => (creating = false)} disabled={saving}
					>Back</Button
				>
				<Button onclick={() => void create()} disabled={!newName.trim() || saving || busy}
					>Create</Button
				>
			</div>
		{:else}
			<div class="space-y-xs">
				<label for="move-location-search" class="block text-label font-bold">{fieldLabel}</label>
				<div class="flex items-center gap-sm">
					<input
						id="move-location-search"
						class="input"
						type="search"
						autocomplete="off"
						placeholder="Type a location"
						bind:value={query}
					/>
					{#if device.isTouch}
						<button
							type="button"
							onclick={() => cameraScan.open()}
							class="btn-icon-touch shrink-0 rounded-control border border-card-edge bg-oak-raised text-ink-faded transition-colors hover:border-ink-pencil hover:text-ink"
							aria-label="Scan a location tag"
							title="Scan a location tag"
						>
							<QrCode size={18} />
						</button>
					{/if}
				</div>
			</div>
			{#if device.isTouch}
				<p class="text-label text-ink-faded">Or scan a location tag.</p>
			{/if}
			{#if recent.length > 0}
				<div class="space-y-xs">
					<span id={recentId} class="block text-label font-bold">Recent</span>
					<ul
						aria-labelledby={recentId}
						class="divide-y divide-card-edge rounded-control border border-card-edge"
					>
						{#each recent as row (row.id)}
							{@render placeRow(row, false)}
						{/each}
					</ul>
				</div>
			{/if}
			{#if rows.length === 0}
				<p class="text-body text-ink-faded">
					{locationStore.flatList.length === 0 ? 'Loading locations…' : 'No location matches.'}
				</p>
			{:else}
				<ul class="divide-y divide-card-edge rounded-control border border-card-edge">
					{#if ontoplevel && !query.trim()}
						<li>
							<button
								type="button"
								class="flex min-h-touch w-full items-center gap-sm px-md py-sm text-left hover:bg-oak-raised disabled:opacity-60 {FOCUS_RING}"
								disabled={busy}
								onclick={() => void pickTop()}
							>
								<span class="block truncate text-body font-bold">Top level</span>
							</button>
						</li>
					{/if}
					{#each rows as row (row.id)}
						{@render placeRow(row, !query.trim())}
					{/each}
				</ul>
			{/if}
			{#if matches && query.trim()}
				{@render matches(query)}
			{/if}
			{#if canCreate}
				<button
					type="button"
					class="flex min-h-touch w-full items-center gap-sm rounded-control border border-card-edge px-md py-sm text-left hover:bg-oak-raised {FOCUS_RING}"
					onclick={startCreate}
				>
					<Plus size={16} class="shrink-0 text-ink-faded" aria-hidden="true" />
					<span class="min-w-0 flex-1 truncate text-body font-bold"
						>New location "{query.trim()}"</span
					>
				</button>
			{/if}
		{/if}
	</div>
</Sheet>

{#if creating}
	<LocationPickerSheet
		bind:open={insideOpen}
		itemName=""
		currentId={insideId}
		{excludeId}
		{excludeCatchAll}
		herePickable
		allowCreate={false}
		title="Inside"
		fieldLabel="Inside"
		taskLabel="Choosing"
		ontoplevel={async () => {
			insideId = null;
			return true;
		}}
		onpick={async (id) => {
			insideId = id;
			return true;
		}}
	/>
{/if}
