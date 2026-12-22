<script lang="ts">
	import { onMount } from 'svelte';
	import { Camera, Check, Ellipsis, Images, MapPin, Plus, Search, X } from 'lucide-svelte';
	import { entities } from '$lib/api/entities';
	import { getConfig } from '$lib/api/settings';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { resolveNavHref } from '$lib/navigation/config';
	import { shelfScan } from '$lib/scan/shelfScan.svelte';
	import { addFiles, removeTilePhoto } from '$lib/shelf/capture';
	import { splitNumber } from '$lib/shelf/review';
	import { cardsOfTile } from '$lib/shelf/leftOut';
	import { CaptureScan } from '$lib/shelf/captureScan.svelte';
	import {
		DEFAULT_LIMITS,
		markTile,
		pendingTiles,
		photoCount,
		removeTile,
		setTileKind,
		type CaptureLimits,
	} from '$lib/shelf/tiles';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import TilePhoto from './TilePhoto.svelte';
	import TilePrintTag from './TilePrintTag.svelte';

	/**
	 * Capture (spec #46): "Photograph what's here", the shelf's location row and a grid of tiles.
	 * A tile is one thing by default (first photo, count, + photo, each photo removable) or
	 * several things (a mark, no + photo). The Take photo tile starts a new tile from the camera
	 * or the gallery. The sticky Find items button reads the tiles not yet read (#170).
	 */
	interface Props {
		/** Find items in the tiles not yet read. Unset: the button stays disabled. */
		onfind?: () => void;
		/** Set while Find items runs: tiles read so far and in all. */
		finding?: { done: number; total: number } | null;
		oncancel?: () => void;
	}
	let { onfind, finding = null, oncancel }: Props = $props();

	const ACCEPT = 'image/jpeg,image/png,image/jpg,image/webp,image/heic,image/heif';

	let limits = $state<CaptureLimits>({ ...DEFAULT_LIMITS });
	let pickerOpen = $state(false);
	let menuTile = $state<string | null>(null);
	let photosTile = $state<string | null>(null);
	let menuOpen = $state(false);
	let photosOpen = $state(false);
	let cameraInput = $state<HTMLInputElement | null>(null);
	let galleryInput = $state<HTMLInputElement | null>(null);
	/** Several gallery files into the open tile (its photos sheet). */
	let tileGalleryInput = $state<HTMLInputElement | null>(null);
	/** The tile a camera shot goes onto; null = a new tile. */
	let target: string | null = null;

	const tiles = $derived(shelfSession.record?.tiles ?? []);
	const unread = $derived(shelfSession.record ? pendingTiles(shelfSession.record).length : 0);
	const count = $derived(shelfSession.record ? photoCount(shelfSession.record) : 0);
	const path = $derived(shelfSession.location ? locationStore.pathOf(shelfSession.location) : null);
	const full = $derived(count >= limits.maxImages);
	const menuFor = $derived(tiles.find((t) => t.id === menuTile) ?? null);
	const photosFor = $derived(tiles.find((t) => t.id === photosTile) ?? null);

	const capture = new CaptureScan({
		lookups: {
			get: (id) => entities.get(id),
			holdersOf: (id) => entities.holdersOf(id),
			nextTag: async () => {
				await printerSettings.ensureLoaded();
				return printerSettings.state?.next_tag_number ?? null;
			},
		},
		record: () => shelfSession.record,
		update: (change) => shelfSession.update(change),
		setLocation: (id) => shelfSession.setLocation(id),
		location: () => shelfSession.location,
		pathOf: (id) => locationStore.pathOf(id),
		notify: (message, undo) =>
			showToast(
				message,
				'success',
				UNDO_TOAST_MS,
				undo ? { action: { label: 'Undo', run: undo } } : {}
			),
		warn: (message) => showToast(message, 'warning'),
	});
	const notice = $derived(capture.notice);
	const markedId = $derived(shelfSession.record?.marks.tile ?? null);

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

	/** Removing a photo of a tile that was read also takes the tile's cards: ask first. */
	let dropAsk = $state<{ tileId: string; cards: number } | null>(null);

	function removePhotoOf(
		tile: { id: string; analysed: boolean; photoIds: string[] },
		photoId: string
	) {
		if (tile.analysed && shelfSession.record) {
			dropAsk = { tileId: tile.id, cards: cardsOfTile(shelfSession.record, tile.id) };
			return;
		}
		const last = tile.photoIds.length === 1;
		void removeTilePhoto(shelfSession, tile.id, photoId);
		if (last) photosOpen = false;
	}

	function dropTile(tileId: string): void {
		let photos: string[] = [];
		shelfSession.update((r) => {
			photos = removeTile(r, tileId);
		});
		void shelfSession.removePhotos(photos);
		dropAsk = null;
		photosOpen = false;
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
				Already on tile {notice.position}
				<span class="mt-xs flex flex-wrap gap-sm">
					<Button variant="line" size="sm" onclick={() => capture.moveHere()}>Move here</Button>
				</span>
			{:else}
				{notice.message}
			{/if}
		</div>
	{/if}

	<ul class="grid grid-cols-2 gap-sm sm:grid-cols-3">
		{#each tiles as tile, i (tile.id)}
			<li
				class="relative overflow-hidden rounded-card bg-card-stock {tile.id === markedId &&
				tile.kind === 'one'
					? 'border-2 border-brass-ink'
					: 'border border-card-edge'}"
			>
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
					{#if tile.analysed}
						<span
							class="absolute bottom-xs left-xs flex size-6 items-center justify-center rounded-round bg-brass-fill text-ink"
							role="img"
							aria-label="Read"
						>
							<Check size={14} aria-hidden="true" />
						</span>
					{/if}
					{#if tile.number || tile.photoIds.length > 1}
						{@const number = tile.number ? splitNumber(tile.number) : null}
						<span
							class="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-xs"
						>
							{#if number}
								<span
									class="min-w-0 flex-1 bg-card-stock/90 px-sm py-xs text-center font-record text-ink"
								>
									{#if number.head}<span class="block text-caption text-ink-faded"
											>{number.head}</span
										>{/if}
									<span class="block text-call-number-lg underline">{number.tail}</span>
								</span>
							{/if}
							{#if tile.photoIds.length > 1}
								<span class="m-xs ml-auto shrink-0 rounded-tag bg-oak-raised/90 px-sm text-caption"
									>{tile.photoIds.length} photos</span
								>
							{/if}
						</span>
					{/if}
				</button>
				<span
					class="pointer-events-none absolute left-xs top-xs rounded-tag bg-oak-raised/90 px-sm text-caption"
					>{i + 1}</span
				>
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
				{#if tile.kind === 'one' && tile.id === markedId}
					<p class="border-t border-ruled-line px-sm py-xs text-caption text-brass-ink">
						Next scan goes here
					</p>
				{:else if tile.kind === 'one' && !tile.analysed}
					<button
						type="button"
						class="flex w-full items-center justify-center border-t border-ruled-line py-sm text-label text-brass-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
						aria-label="Send scans to tile {i + 1}"
						onclick={() => shelfSession.update((r) => void markTile(r, tile.id))}
					>
						Send scans here
					</button>
				{/if}
				{#if tile.moveFrom}
					<p class="px-sm py-xs text-caption text-ink-faded">
						{tile.number} · moves from {tile.moveFrom.name} on Submit all
					</p>
				{/if}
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
	<input
		type="file"
		accept={ACCEPT}
		multiple
		class="hidden"
		bind:this={tileGalleryInput}
		onchange={(e) => void onFiles(e, photosTile)}
	/>

	<div
		class="bottom-nav-offset sticky z-30 -mx-gutter border-t border-card-edge bg-oak-raised px-gutter py-sm lg:bottom-0 lg:mx-0 lg:rounded-card lg:border"
	>
		<Button
			variant="primary"
			full
			disabled={unread === 0 || !onfind}
			loading={finding !== null}
			onclick={onfind}
		>
			<Search size={18} aria-hidden="true" />
			{#if finding}
				Reading tile {Math.min(finding.done + 1, finding.total)} of {finding.total}…
			{:else}
				Find items in {unread}
				{unread === 1 ? 'tile' : 'tiles'}
			{/if}
		</Button>
		{#if finding && oncancel}
			<Button variant="text" size="sm" full onclick={oncancel}>Cancel</Button>
		{/if}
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
