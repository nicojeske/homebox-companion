<script lang="ts">
	import { onMount } from 'svelte';
	import { ArrowRight, Camera, Images, MapPin, Search, X } from 'lucide-svelte';
	import { getConfig } from '$lib/api/settings';
	import BottomBar from '$lib/components/BottomBar.svelte';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import CameraInput from '$lib/components/photos/CameraInput.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { resolveNavHref } from '$lib/navigation/config';
	import { shelfScan } from '$lib/scan/shelfScan.svelte';
	import { addFiles, removeTilePhoto } from '$lib/shelf/capture';
	import { itemsHeading } from '$lib/shelf/review';
	import { cardsOfTile } from '$lib/shelf/leftOut';
	import {
		captureBar,
		DEFAULT_LIMITS,
		markedTile,
		photoCount,
		type CaptureLimits,
	} from '$lib/shelf/tiles';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { shelfCapture } from '$lib/workflows/shelfCapture.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import TilePhoto from './TilePhoto.svelte';
	import ShelfTile from './ShelfTile.svelte';

	/**
	 * Capture (spec #46): "Photograph what's here", the shelf's location row and a grid of tiles.
	 * The tiles are drawn by `ShelfTile`; tapping a photo opens its photos sheet. The Take photo
	 * tile starts a new tile from the camera or the gallery; a camera shot goes through Crop &
	 * rotate first, and the tile keeps only the crop. The button in the bottom bar reads
	 * the tiles not yet read (#170), or leads back to Review when there is nothing new (#204).
	 */
	interface Props {
		/** Find items in the tiles not yet read. Unset: the button stays disabled. */
		onfind?: () => void;
		/** Set while Find items runs: tiles read so far and in all. */
		finding?: { done: number; total: number } | null;
		oncancel?: () => void;
		/** Back to Review's cards. */
		onback?: () => void;
	}
	let { onfind, finding = null, oncancel, onback }: Props = $props();

	const ACCEPT = 'image/jpeg,image/png,image/jpg,image/webp,image/heic,image/heif';

	let limits = $state<CaptureLimits>({ ...DEFAULT_LIMITS });
	let pickerOpen = $state(false);
	let photosTile = $state<string | null>(null);
	let photosOpen = $state(false);
	let camera = $state<CameraInput | null>(null);
	let galleryInput = $state<HTMLInputElement | null>(null);
	/** Several gallery files into the open tile (its photos sheet). */
	let tileGalleryInput = $state<HTMLInputElement | null>(null);
	/** The tile a camera shot goes onto; null = a new tile. */
	let target: string | null = null;

	const tiles = $derived(shelfSession.record?.tiles ?? []);
	const bar = $derived(
		shelfSession.record ? captureBar(shelfSession.record) : ({ kind: 'find', tiles: 0 } as const)
	);
	const count = $derived(shelfSession.record ? photoCount(shelfSession.record) : 0);
	const path = $derived(shelfSession.location ? locationStore.pathOf(shelfSession.location) : null);
	const full = $derived(count >= limits.maxImages);
	const photosFor = $derived(tiles.find((t) => t.id === photosTile) ?? null);

	const capture = shelfCapture.scan;
	const notice = $derived(capture.notice);
	const markedId = $derived(shelfSession.record ? markedTile(shelfSession.record)?.id : null);

	async function openHolder(id: string, isLocation: boolean): Promise<void> {
		if (isLocation) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			await goto(resolveNavHref(`/locations/${encodeURIComponent(id)}`));
		} else {
			await goto(resolve('/items/[id]', { id }));
		}
	}

	onMount(() => {
		const unregisterScan = shelfScan.set('capture', (code) => capture.onCode(code));
		void getConfig()
			.then((c) => {
				limits = { maxImages: c.capture_max_images, maxFileSizeMb: c.capture_max_file_size_mb };
			})
			.catch(() => {});
		return unregisterScan;
	});

	function take(tileId: string | null): void {
		target = tileId;
		camera?.open();
	}

	async function onFiles(event: Event, tileId: string | null): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const files = Array.from(input.files ?? []);
		input.value = ''; // the same file can be chosen again
		await add(files, tileId);
	}

	async function add(files: File[], tileId: string | null): Promise<void> {
		await addFiles(shelfSession, files, {
			limits,
			tileId: tileId ?? undefined,
			notify: (m) => showToast(m, 'warning'),
		});
	}

	/** Removing a photo of a tile that was read also takes the tile's cards: ask first. */
	let dropAsk = $state<{ tileId: string; cards: number } | null>(null);

	/** A tile's Remove: a read one asks first, its cards go with it. */
	function removeTileOf(tile: { id: string; analysed: boolean }) {
		if (tile.analysed) askDrop(tile.id);
		else shelfCapture.dropTile(tile.id);
	}

	function askDrop(tileId: string) {
		if (!shelfSession.record) return;
		dropAsk = { tileId, cards: cardsOfTile(shelfSession.record, tileId) };
	}

	function removePhotoOf(
		tile: { id: string; analysed: boolean; photoIds: string[] },
		photoId: string
	) {
		if (tile.analysed) {
			// The photos sheet would sit over the question: close it first.
			photosOpen = false;
			askDrop(tile.id);
			return;
		}
		const last = tile.photoIds.length === 1;
		void removeTilePhoto(shelfSession, tile.id, photoId);
		if (last) photosOpen = false;
	}

	function dropTile(tileId: string): void {
		shelfCapture.dropTile(tileId);
		dropAsk = null;
		photosOpen = false;
	}

	function openPhotos(id: string): void {
		photosTile = id;
		photosOpen = true;
	}
</script>

<div class="space-y-lg font-interface text-ink">
	<button
		type="button"
		class="flex min-h-touch w-full items-center gap-sm rounded-card bg-card-stock px-md py-sm text-left text-body {FOCUS_RING}"
		onclick={() => (pickerOpen = true)}
	>
		<MapPin size={15} class="shrink-0 text-ink-pencil" aria-hidden="true" />
		<span class="min-w-0 flex-1 truncate">{path ?? 'No location'}</span>
		<span class="text-brass-ink">Change</span>
	</button>

	<h2 class="text-card-name">Photograph what's here</h2>

	{#if notice}
		<div class="rounded-card border border-late-red p-gutter text-label text-late-red" role="alert">
			{#if notice.kind === 'held'}
				Already on <span class="font-semibold">{notice.holder.name}</span>
				<span class="mt-xs flex flex-wrap gap-sm">
					<Button
						variant="line"
						size="sm"
						onclick={() => void openHolder(notice.holder.id, notice.holder.isLocation)}
					>
						{notice.holder.isLocation ? 'Open that location' : 'Open that item'}
					</Button>
					<Button variant="line" size="sm" onclick={() => capture.moveTagHere()}>
						Move tag here
					</Button>
				</span>
			{:else if notice.kind === 'heldInSession'}
				Already on {notice.place}
				{#if notice.canMove}
					<span class="mt-xs flex flex-wrap gap-sm">
						<Button variant="line" size="sm" onclick={() => capture.moveHere()}>Move here</Button>
					</span>
				{/if}
			{:else}
				{notice.message}
			{/if}
		</div>
	{/if}

	<ul class="grid grid-cols-2 gap-sm sm:grid-cols-3">
		{#each tiles as tile, i (tile.id)}
			<ShelfTile
				{tile}
				position={i + 1}
				marked={tile.id === markedId}
				reading={finding !== null}
				{full}
				onphotos={() => openPhotos(tile.id)}
				onremove={() => removeTileOf(tile)}
				ontake={() => take(tile.id)}
			/>
		{/each}
		<li>
			<div
				class="flex aspect-square flex-col items-center justify-center gap-xs rounded-card border border-dashed border-ink-pencil text-ink-faded"
			>
				<button
					type="button"
					class="flex flex-1 flex-col items-center justify-center gap-xs px-md disabled:text-ink-pencil {FOCUS_RING}"
					disabled={full}
					onclick={() => take(null)}
				>
					<Camera size={26} aria-hidden="true" />
					<span class="text-label">Take photo</span>
				</button>
				<button
					type="button"
					class="flex min-h-touch items-center gap-xs px-sm text-label text-brass-ink disabled:text-ink-pencil {FOCUS_RING}"
					disabled={full}
					onclick={() => galleryInput?.click()}
				>
					<Images size={14} aria-hidden="true" /> From gallery
				</button>
			</div>
		</li>
	</ul>

	<p class="text-caption text-ink-pencil">
		{count} / {limits.maxImages} photos &middot; {limits.maxFileSizeMb} MB per photo
	</p>

	<CameraInput bind:this={camera} accept={ACCEPT} onphoto={(photo) => void add([photo], target)} />
	<input
		type="file"
		accept={ACCEPT}
		multiple
		class="hidden"
		bind:this={galleryInput}
		onchange={(e) => void onFiles(e, null)}
	/>
	<input
		type="file"
		accept={ACCEPT}
		multiple
		class="hidden"
		bind:this={tileGalleryInput}
		onchange={(e) => void onFiles(e, photosTile)}
	/>

	<BottomBar>
		<Button
			variant="primary"
			full
			disabled={bar.kind === 'back' ? !onback : bar.tiles === 0 || !onfind}
			loading={finding !== null}
			onclick={bar.kind === 'back' ? onback : onfind}
		>
			{#if finding}
				{finding.done} of {finding.total} {finding.total === 1 ? 'tile' : 'tiles'} read
			{:else if bar.kind === 'back'}
				<ArrowRight size={18} aria-hidden="true" />
				Back to {bar.items > 0 ? itemsHeading(bar.items) : 'Review'}
			{:else}
				<Search size={18} aria-hidden="true" />
				Find items{bar.tiles > 0 ? ` in ${bar.tiles} ${bar.tiles === 1 ? 'tile' : 'tiles'}` : ''}
			{/if}
		</Button>
		{#if finding && oncancel}
			<Button variant="text" size="sm" full onclick={oncancel}>Cancel</Button>
		{/if}
	</BottomBar>
</div>

<LocationPickerSheet
	bind:open={pickerOpen}
	itemName=""
	title="Scan a shelf in…"
	fieldLabel="Shelf"
	taskLabel="Scanning a shelf"
	currentId={shelfSession.location}
	onpick={async (id) => {
		await shelfCapture.setLocation(id);
		return true;
	}}
/>

<Sheet bind:open={photosOpen} title="Photos on this tile">
	{#if photosFor}
		{#if photosFor.kind === 'one' && !photosFor.analysed}
			<Button variant="line" full disabled={full} onclick={() => tileGalleryInput?.click()}>
				<Images size={14} aria-hidden="true" /> Add from gallery
			</Button>
		{/if}
		<ul class="mt-sm grid grid-cols-3 gap-sm">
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
						onclick={() => removePhotoOf(photosFor, photoId)}
					>
						<X size={16} aria-hidden="true" />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</Sheet>

<ConfirmDialog
	open={dropAsk !== null}
	title="Remove this tile?"
	message={dropAsk && dropAsk.cards > 0
		? `It was read: its ${dropAsk.cards} ${dropAsk.cards === 1 ? 'card goes' : 'cards go'} with it, left out ones too.`
		: 'It was read, and nothing was found on it.'}
	confirmLabel="Remove tile"
	danger
	onConfirm={() => dropAsk && dropTile(dropAsk.tileId)}
	onCancel={() => (dropAsk = null)}
/>
