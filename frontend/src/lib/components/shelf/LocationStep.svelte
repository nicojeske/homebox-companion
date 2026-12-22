<script lang="ts">
	import { onMount } from 'svelte';
	import { Clock, MapPin, ScanLine } from 'lucide-svelte';
	import { entities } from '$lib/api/entities';
	import { locations as locationsApi } from '$lib/api/locations';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import {
		loadRecentPlaces,
		recentPlaceEntries,
		type RecentPlace,
	} from '$lib/locations/recentPlaces';
	import { tellScan } from '$lib/scan/camera/cameraResult.svelte';
	import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
	import { classifyLocationStepCode } from '$lib/scan/shelfLocationCode';
	import { shelfScan } from '$lib/scan/shelfScan.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { readNextTag } from '$lib/scan/lookup';
	import { defaultLocation, loadLastLocation } from '$lib/utils/quickAddLocation';

	/**
	 * The Location step (spec #46): "Where are you scanning?". The big card's Continue defaults to
	 * the way in's preset, else the shelf the open session is at, else the last location used for
	 * an add on this device. A location code scanned here picks it and moves on, as do a Recent
	 * place and the picker's choice.
	 */
	interface Props {
		/** The `?location=` preset of the way in. */
		preset: string | null;
		/** The open session's location (Back came here from Capture). */
		sessionLocation: string | null;
		/** Picks the shelf and moves on to Capture. */
		onpick: (locationId: string) => Promise<void>;
	}

	let { preset, sessionLocation, onpick }: Props = $props();

	let pickerOpen = $state(false);
	let recent = $state<RecentPlace[]>([]);
	let busy = $state(false);

	const choice = $derived.by(() => {
		for (const id of [preset, sessionLocation]) {
			const path = id ? locationStore.pathOf(id) : undefined;
			if (id && path !== undefined) {
				return { id, path, label: id === preset ? 'Preset' : 'This shelf' };
			}
		}
		const last = defaultLocation({
			remembered: loadLastLocation(),
			pathOf: (id) => locationStore.pathOf(id),
		});
		return last ? { id: last.id, path: last.path, label: 'Last used' } : null;
	});

	async function pick(id: string): Promise<boolean> {
		if (busy) return false;
		busy = true;
		try {
			await onpick(id);
			return true;
		} finally {
			busy = false;
		}
	}

	onMount(() => {
		if (locationStore.flatList.length === 0) void locationNavigator.loadTree();
		void (async () => {
			const ids = loadRecentPlaces();
			if (ids.length === 0) return;
			try {
				recent = recentPlaceEntries(ids, (await locationsApi.overview()).locations);
			} catch {
				// Recent places is a convenience: hidden when it cannot load.
			}
		})();
		return shelfScan.set('location', async (code) => {
			const found = await classifyLocationStepCode(code, {
				get: (id) => entities.get(id),
				holdersOf: (id) => entities.holdersOf(id),
				nextTag: readNextTag,
			});
			if ('toast' in found) {
				tellScan(found.toast, 'info');
				return false;
			}
			if ('notForTask' in found) return found;
			return pick(found.locationId);
		});
	});
</script>

<div class="space-y-lg font-interface text-ink">
	<div>
		<h2 class="text-card-name">Where are you scanning?</h2>
		<p class="mt-xs text-body text-ink-faded">
			Everything on this shelf goes here. You can change single items in Review.
		</p>
	</div>

	{#if choice}
		<div
			class="flex items-center gap-md rounded-card border-2 border-brass-ink bg-brass-wash p-gutter"
		>
			<MapPin size={22} class="shrink-0 text-brass-ink" aria-hidden="true" />
			<div class="min-w-0 flex-1">
				<span class="block text-caption text-brass-ink">{choice.label}</span>
				<span class="block break-words text-typed-entry">{choice.path}</span>
			</div>
			<Button variant="primary" size="sm" disabled={busy} onclick={() => void pick(choice.id)}>
				Continue
			</Button>
		</div>
	{/if}

	<button
		type="button"
		class="flex w-full items-center gap-sm rounded-card border border-dashed border-ink-pencil p-gutter text-left text-body text-ink-faded {FOCUS_RING} {TOUCH_HIT_AREA} relative"
		onclick={() => cameraScan.open()}
	>
		<ScanLine size={18} class="shrink-0" aria-hidden="true" />
		Scan a location code to use that one
	</button>

	{#if recent.length > 0}
		<section aria-labelledby="shelf-recent">
			<h3 id="shelf-recent" class="mb-xs text-caption text-ink-pencil">Recent places</h3>
			<ul>
				{#each recent as place (place.id)}
					<li class="border-b border-ruled-line">
						<button
							type="button"
							class="flex w-full items-center gap-sm py-md text-left text-body {FOCUS_RING} {TOUCH_HIT_AREA}"
							disabled={busy}
							onclick={() => void pick(place.id)}
						>
							<Clock size={15} class="shrink-0 text-ink-pencil" aria-hidden="true" />
							<span class="min-w-0 flex-1 break-words">
								{locationStore.pathOf(place.id) ??
									(place.parent ? `${place.parent} › ${place.name}` : place.name)}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<Button variant="text" onclick={() => (pickerOpen = true)}>Pick another location…</Button>
</div>

<LocationPickerSheet
	bind:open={pickerOpen}
	itemName=""
	title="Scan a shelf in…"
	fieldLabel="Shelf"
	taskLabel="Scanning a shelf"
	{busy}
	onpick={pick}
/>
