<script lang="ts">
	import { onMount } from 'svelte';
	import { Camera, Ellipsis, Images, MapPin, Plus, Sparkles, X } from 'lucide-svelte';
	import { getConfig } from '$lib/api/settings';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import Sheet from '$lib/components/Sheet.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import { addFiles, removeTilePhoto } from '$lib/shelf/capture';
	import { DEFAULT_LIMITS, photoCount, setTileKind, type CaptureLimits } from '$lib/shelf/tiles';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import TilePhoto from './TilePhoto.svelte';
	import TilePrintTag from './TilePrintTag.svelte';

	/**
	 * Capture (spec #46): "Photograph what's here", the shelf's location row and a grid of tiles.
	 * A tile is one thing by default (first photo, count, + photo, each photo removable) or
	 * several things (a mark, no + photo). The Take photo tile starts a new tile from the camera
	 * or the gallery. Find items is #170's: the sticky button is here, disabled until then.
	 */
	interface Props {
		/** Find items in the tiles (#170). Unset: the button stays disabled. */
		onfind?: () => void;
	}
	let { onfind }: Props = $props();

	const ACCEPT = 'image/jpeg,image/png,image/jpg,image/webp,image/heic,image/heif';

	let limits = $state<CaptureLimits>({ ...DEFAULT_LIMITS });
	let pickerOpen = $state(false);
	let menuTile = $state<string | null>(null);
	let photosTile = $state<string | null>(null);
	let menuOpen = $state(false);
	let photosOpen = $state(false);
	let cameraInput = $state<HTMLInputElement | null>(null);
	let galleryInput = $state<HTMLInputElement | null>(null);
	/** The tile a camera shot goes onto; null = a new tile. */
	let target: string | null = null;

	const tiles = $derived(shelfSession.record?.tiles ?? []);
	const count = $derived(shelfSession.record ? photoCount(shelfSession.record) : 0);
	const path = $derived(shelfSession.location ? locationStore.pathOf(shelfSession.location) : null);
	const full = $derived(count >= limits.maxImages);
	const menuFor = $derived(tiles.find((t) => t.id === menuTile) ?? null);
	const photosFor = $derived(tiles.find((t) => t.id === photosTile) ?? null);

	onMount(() => {
		void getConfig()
			.then((c) => {
				limits = { maxImages: c.capture_max_images, maxFileSizeMb: c.capture_max_file_size_mb };
			})
			.catch(() => {});
	});

	function take(tileId: string | null): void {
		target = tileId;
		cameraInput?.click();
	}

	async function onFiles(event: Event, tileId: string | null): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const files = Array.from(input.files ?? []);
		input.value = ''; // the same file can be chosen again
		await addFiles(shelfSession, files, {
			limits,
			tileId: tileId ?? undefined,
			notify: (m) => showToast(m, 'warning'),
		});
	}

	function toggleKind(id: string, kind: 'one' | 'several'): void {
		let ok = true;
		shelfSession.update((r) => {
			ok = setTileKind(r, id, kind);
		});
		if (!ok) showToast('Remove the extra photos first: several things takes one photo.', 'warning');
		menuOpen = false;
	}

	function openMenu(id: string): void {
		menuTile = id;
		menuOpen = true;
	}
	function openPhotos(id: string): void {
		photosTile = id;
		photosOpen = true;
	}
</script>

<div class="space-y-lg font-interface text-ink">
	<button
		type="button"
		class="flex w-full items-center gap-sm rounded-card bg-card-stock px-md py-sm text-left text-body {FOCUS_RING} {TOUCH_HIT_AREA}"
		onclick={() => (pickerOpen = true)}
	>
		<MapPin size={15} class="shrink-0 text-ink-pencil" aria-hidden="true" />
		<span class="min-w-0 flex-1 truncate">{path ?? 'No location'}</span>
		<span class="text-brass-ink">Change</span>
	</button>

	<h2 class="text-card-name">Photograph what's here</h2>

	<ul class="grid grid-cols-2 gap-sm sm:grid-cols-3">
		{#each tiles as tile, i (tile.id)}
			<li class="relative overflow-hidden rounded-card border border-card-edge bg-card-stock">
				<button
					type="button"
					class="relative block aspect-square w-full bg-oak-raised {FOCUS_RING}"
					aria-label="Tile {i + 1}: {tile.photoIds.length} photo{tile.photoIds.length === 1
						? ''
						: 's'}, manage photos"
					onclick={() => openPhotos(tile.id)}
				>
					{#key tile.photoIds[0]}
						<TilePhoto load={() => shelfSession.photoBlob(tile.photoIds[0])} />
					{/key}
					{#if tile.number}
						<span
							class="absolute inset-x-0 bottom-0 bg-card-stock/90 px-sm py-xs text-center font-record text-call-number-lg text-ink"
							>{tile.number}</span
						>
					{/if}
				</button>
				<span
					class="pointer-events-none absolute left-xs top-xs rounded-tag bg-oak-raised/90 px-sm text-caption"
					>{i + 1}</span
				>
				{#if tile.photoIds.length > 1}
					<span
						class="pointer-events-none absolute bottom-xs right-xs rounded-tag bg-oak-raised/90 px-sm text-caption"
						>{tile.photoIds.length} photos</span
					>
				{/if}
				{#if tile.kind === 'several'}
					<span
						class="pointer-events-none absolute left-xs top-1/2 rounded-tag bg-brass-wash px-sm text-caption text-brass-ink"
						>Several things</span
					>
				{/if}
				<button
					type="button"
					class="absolute right-0 top-0 flex min-h-touch min-w-touch items-center justify-center bg-oak-raised/90 text-ink-faded {FOCUS_RING}"
					aria-label="Tile {i + 1} options"
					disabled={tile.analysed}
					onclick={() => openMenu(tile.id)}
				>
					<Ellipsis size={18} aria-hidden="true" />
				</button>
				{#if tile.kind === 'one' && !tile.analysed}
					<TilePrintTag tileId={tile.id} />
					<button
						type="button"
						class="flex w-full items-center justify-center gap-xs border-t border-ruled-line py-sm text-label text-brass-ink disabled:text-ink-pencil {FOCUS_RING} {TOUCH_HIT_AREA}"
						disabled={full}
						aria-label="Add photo to tile {i + 1}"
						onclick={() => take(tile.id)}
					>
						<Plus size={14} aria-hidden="true" /> photo
					</button>
				{/if}
			</li>
		{/each}
		<li>
			<div
				class="flex aspect-square flex-col items-center justify-center gap-xs rounded-card border border-dashed border-ink-pencil text-ink-faded"
			>
				<button
					type="button"
					class="flex flex-1 flex-col items-center justify-center gap-xs px-md disabled:text-ink-pencil {FOCUS_RING} {TOUCH_HIT_AREA}"
					disabled={full}
					onclick={() => take(null)}
				>
					<Camera size={26} aria-hidden="true" />
					<span class="text-label">Take photo</span>
				</button>
				<button
					type="button"
					class="flex items-center gap-xs pb-sm text-label text-brass-ink disabled:text-ink-pencil {FOCUS_RING} {TOUCH_HIT_AREA}"
					disabled={full}
					onclick={() => galleryInput?.click()}
				>
					<Images size={14} aria-hidden="true" /> From gallery
				</button>
			</div>
		</li>
	</ul>

	<p class="text-caption text-ink-pencil">
		{count} / {limits.maxImages} photos &middot; {limits.maxFileSizeMb}MB per file
	</p>

	<input
		type="file"
		accept={ACCEPT}
		capture="environment"
		class="hidden"
		bind:this={cameraInput}
		onchange={(e) => void onFiles(e, target)}
	/>
	<input
		type="file"
		accept={ACCEPT}
		multiple
		class="hidden"
		bind:this={galleryInput}
		onchange={(e) => void onFiles(e, null)}
	/>

	<div
		class="bottom-nav-offset sticky z-30 -mx-gutter border-t border-card-edge bg-oak-raised px-gutter py-sm lg:bottom-0 lg:mx-0 lg:rounded-card lg:border"
	>
		<Button variant="primary" full disabled={tiles.length === 0 || !onfind} onclick={onfind}>
			<Sparkles size={18} aria-hidden="true" />
			Find items in {tiles.length}
			{tiles.length === 1 ? 'tile' : 'tiles'}
		</Button>
	</div>
</div>

<LocationPickerSheet
	bind:open={pickerOpen}
	itemName=""
	title="Scan a shelf in…"
	fieldLabel="Shelf"
	taskLabel="Scanning a shelf"
	currentId={shelfSession.location}
	onpick={async (id) => {
		await shelfSession.setLocation(id);
		return true;
	}}
/>

<Sheet bind:open={menuOpen} title="Tile options">
	{#if menuFor}
		<div class="space-y-sm">
			{#if menuFor.kind === 'one'}
				<Button variant="line" full onclick={() => toggleKind(menuFor.id, 'several')}>
					Several things
				</Button>
				<p class="text-caption text-ink-pencil">
					One photo of a shelf with many items: each one gets its own card in Review.
				</p>
			{:else}
				<Button variant="line" full onclick={() => toggleKind(menuFor.id, 'one')}>One thing</Button>
			{/if}
		</div>
	{/if}
</Sheet>

<Sheet bind:open={photosOpen} title="Photos on this tile">
	{#if photosFor}
		<ul class="grid grid-cols-3 gap-sm">
			{#each photosFor.photoIds as photoId, j (photoId)}
				<li class="relative aspect-square overflow-hidden rounded-card bg-oak-raised">
					<TilePhoto load={() => shelfSession.photoBlob(photoId)} />
					{#if j === 0}
						<span class="absolute bottom-xs left-xs rounded-tag bg-oak-raised/90 px-sm text-caption"
							>Primary</span
						>
					{/if}
					<button
						type="button"
						class="absolute right-0 top-0 flex min-h-touch min-w-touch items-center justify-center bg-oak-raised/90 {FOCUS_RING}"
						aria-label="Remove photo {j + 1}"
						onclick={() => {
							const last = photosFor.photoIds.length === 1;
							void removeTilePhoto(shelfSession, photosFor.id, photoId);
							if (last) photosOpen = false;
						}}
					>
						<X size={16} aria-hidden="true" />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</Sheet>
