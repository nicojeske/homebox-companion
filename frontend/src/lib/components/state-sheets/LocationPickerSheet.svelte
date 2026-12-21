<script lang="ts">
	import { untrack } from 'svelte';
	import { Check, QrCode } from 'lucide-svelte';
	import { entities } from '$lib/api/entities';
	import Sheet from '$lib/components/Sheet.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
	import { locationFromCode } from '$lib/scan/locationTask';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { spacing } from '$lib/theme/tokens.js';
	import { pickerRows } from '$lib/utils/locationPicker';

	/**
	 * The location picker (spec #40, Move): the location tree with type-ahead, in a sheet. Picking
	 * a row calls `onpick`; true closes the sheet. On touch devices, while it is open it holds the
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
	}: Props = $props();

	let query = $state('');
	const rows = $derived(pickerRows(locationStore.flatList, query, currentId));

	// The tree is loaded once per session; open the sheet with a reset search.
	$effect(() => {
		if (!open) return;
		query = '';
		if (locationStore.flatList.length === 0) void locationNavigator.loadTree();
	});

	async function pick(locationId: string): Promise<void> {
		if (busy) return;
		if (await onpick(locationId)) open = false;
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
					if (found.locationId === currentId && !herePickable) {
						showToast(`${itemName} is already there`, 'warning');
						return false;
					}
					return onpick(found.locationId).then((done) => {
						if (done) open = false;
						return done;
					});
				},
			})
		);
	});
</script>

<Sheet bind:open {title}>
	<div class="space-y-md">
		{#if itemName}<p class="text-label text-ink-faded">{itemName}</p>{/if}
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
		{#if rows.length === 0}
			<p class="text-body text-ink-faded">
				{locationStore.flatList.length === 0 ? 'Loading locations…' : 'No location matches.'}
			</p>
		{:else}
			<ul class="divide-y divide-card-edge rounded-control border border-card-edge">
				{#each rows as row (row.id)}
					<li>
						<button
							type="button"
							class="flex min-h-touch w-full items-center gap-sm px-md py-sm text-left hover:bg-oak-raised disabled:opacity-60 {FOCUS_RING}"
							style:padding-left={query.trim()
								? undefined
								: `calc(${spacing.md} + ${row.depth} * ${spacing.lg})`}
							disabled={(row.here && !herePickable) || busy}
							onclick={() => void pick(row.id)}
						>
							<span class="min-w-0 flex-1">
								<span class="block truncate text-body font-bold">{row.name}</span>
								{#if query.trim() && row.parentPath}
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
				{/each}
			</ul>
		{/if}
	</div>
</Sheet>
