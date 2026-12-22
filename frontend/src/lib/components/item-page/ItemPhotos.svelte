<script lang="ts">
	import { onDestroy } from 'svelte';
	import { ImageIcon, Star } from 'lucide-svelte';
	import { items as itemsApi, type BlobUrlResult } from '$lib/api';
	import { STRIP_TILE_PX, stepPhoto, stripOrder } from '$lib/components/gallery';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import PhotoAddTiles from '$lib/components/photos/PhotoAddTiles.svelte';
	import CropRotateEditor from '$lib/components/photo-edit/CropRotateEditor.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import { createLogger } from '$lib/utils/logger';
	import { clipboardImages } from '$lib/utils/photoUpload';
	import type { ItemDetail } from '$lib/types';
	import PhotoViewer from './PhotoViewer.svelte';
	import { photoFile, type CropStatus } from './photoFile';

	/**
	 * The item card's photo strip (spec #40, Item card; DESIGN.md, Full card): every photo, the
	 * primary first and starred, ending in the add tiles: Camera and Gallery on touch, one +
	 * that opens a file picker on mouse, where Ctrl+V pastes an image (the card takes a drop). A tile
	 * opens the viewer, where Set as primary, Crop & rotate and Delete act on the photo shown. Upload
	 * errors show under the strip. The card calls `openViewer` from its photo and `addPhoto` when it
	 * has none: on touch that offers Camera and Gallery in a sheet, on mouse it opens the picker.
	 */
	interface Props {
		item: ItemDetail;
	}

	let { item }: Props = $props();

	const log = createLogger({ prefix: 'ItemPhotos' });

	const photos = $derived(stripOrder(item.attachments));
	const ids = $derived(photos.map((p) => p.id));
	const uploading = $derived(itemDetailWorkflow.photosUploading);

	let addTiles = $state<PhotoAddTiles | null>(null);
	let choosing = $state(false);

	/** Offer Camera and Gallery (touch) or open the file picker (mouse). */
	export function addPhoto(): void {
		if (device.isTouch) choosing = true;
		else addTiles?.open();
	}

	function chosen(files: File[]): void {
		choosing = false;
		void itemDetailWorkflow.addPhotos(files);
	}

	function handlePaste(event: ClipboardEvent): void {
		const images = clipboardImages(event.clipboardData);
		if (images.length === 0) return; // text pastes go on as usual
		event.preventDefault();
		void itemDetailWorkflow.addPhotos(images);
	}

	// ---------------------------------------------------------------------------
	// Thumbnails: blob URLs keyed by photo ID, revoked when the photo is gone or on leave
	// ---------------------------------------------------------------------------

	let thumbnails = $state<Record<string, string>>({});
	const revokes: Record<string, () => void> = {};

	onDestroy(() => {
		for (const revoke of Object.values(revokes)) revoke();
	});

	$effect(() => {
		const current = new Set(ids);
		for (const id of ids) if (!(id in thumbnails) && !(id in revokes)) loadThumbnail(id);
		for (const id of Object.keys(thumbnails)) {
			if (current.has(id)) continue;
			revokes[id]?.();
			delete revokes[id];
			const next = { ...thumbnails };
			delete next[id];
			thumbnails = next;
		}
	});

	function loadThumbnail(id: string): void {
		revokes[id] = () => {}; // loading: don't ask twice
		itemsApi
			.getThumbnail(item.id, id, { width: 256 })
			.then((result: BlobUrlResult) => {
				revokes[id] = result.revoke;
				thumbnails = { ...thumbnails, [id]: result.url };
			})
			.catch((err) => {
				delete revokes[id];
				log.debug(`Failed to load thumbnail for photo ${id}:`, err);
			});
	}

	// ---------------------------------------------------------------------------
	// Viewer
	// ---------------------------------------------------------------------------

	let viewingId = $state<string | null>(null);
	let pendingId = $state<string | null>(null);
	let returnFocus: HTMLElement | null = null;

	/** Open the viewer on `photoId` (the primary photo when it is not one of the item's). */
	export function openViewer(photoId?: string | null): void {
		const id = photoId && ids.includes(photoId) ? photoId : (ids[0] ?? null);
		if (!id) return;
		returnFocus = document.activeElement as HTMLElement | null;
		viewingId = id;
	}

	function closeViewer(): void {
		cropping = null;
		viewingId = null;
		returnFocus?.focus();
		returnFocus = null;
	}

	/** Stepping away from a photo still being fetched for Crop & rotate drops that edit. */
	function step(id: string): void {
		if (cropStatus === 'loading') cropping = null;
		viewingId = id;
	}

	async function setPrimary(id: string): Promise<void> {
		pendingId = id;
		try {
			await itemDetailWorkflow.setPrimaryAttachment(id);
		} finally {
			pendingId = null;
		}
	}

	// ---------------------------------------------------------------------------
	// Crop & rotate: fetch the photo, edit it, then the workflow swaps it for the copy
	// ---------------------------------------------------------------------------

	/** The photo being cropped; its file once it's fetched (the editor is open). */
	let cropping = $state<{ id: string; file: File | null } | null>(null);
	const cropStatus = $derived<CropStatus>(
		itemDetailWorkflow.photoReplacing
			? 'saving'
			: cropping?.file
				? 'editing'
				: cropping
					? 'loading'
					: 'idle'
	);

	async function startCrop(id: string): Promise<void> {
		const photo = photos.find((p) => p.id === id);
		if (!photo || cropStatus !== 'idle') return;
		cropping = { id, file: null };
		try {
			const file = await photoFile(item.id, photo);
			if (cropping?.id === id) cropping = { id, file };
		} catch (err) {
			log.error(`Failed to fetch photo ${id} for Crop & rotate:`, err);
			if (cropping?.id === id) cropping = null;
			showToast("Couldn't open the photo. Try again.", 'error');
		}
	}

	/** Save: the editor closes, the viewer shows the busy state, then the copy. */
	async function saveCrop(file: File): Promise<void> {
		if (!cropping) return;
		const { id } = cropping;
		cropping = null;
		pendingId = id;
		try {
			const copyId = await itemDetailWorkflow.replacePhoto(id, file);
			if (copyId && viewingId === id) viewingId = copyId;
		} finally {
			pendingId = null;
		}
	}

	async function remove(id: string): Promise<void> {
		const next = stepPhoto(ids, id, 1);
		pendingId = id;
		try {
			const deleted = await itemDetailWorkflow.deleteAttachment(id);
			if (deleted && viewingId === id) {
				if (next && next !== id) viewingId = next;
				else closeViewer();
			}
		} finally {
			pendingId = null;
		}
	}
</script>

<svelte:window onpaste={handlePaste} />

<div class="mt-md">
	<ul aria-label="Photos" class="flex gap-sm overflow-x-auto pb-xs">
		{#each photos as photo, index (photo.id)}
			<li class="shrink-0">
				<button
					type="button"
					class="relative block rounded-tag {FOCUS_RING}"
					style="width: {STRIP_TILE_PX}px; height: {STRIP_TILE_PX}px;"
					onclick={() => openViewer(photo.id)}
					aria-label="View photo {index + 1} of {photos.length}{photo.primary ? ' (primary)' : ''}"
				>
					{#if thumbnails[photo.id]}
						<img
							src={thumbnails[photo.id]}
							alt=""
							class="h-full w-full rounded-tag object-cover"
							draggable="false"
						/>
					{:else}
						<span
							class="grid h-full w-full place-items-center rounded-tag bg-tab-ledge text-ink-faded"
							aria-hidden="true"
						>
							<ImageIcon size={22} />
						</span>
					{/if}
					{#if photo.primary}
						<span
							data-theme="night"
							class="absolute left-xs top-xs rounded-round bg-oak/80 p-xs"
							title="Primary photo"
						>
							<Star size={12} class="fill-current text-ink" aria-hidden="true" />
						</span>
					{/if}
				</button>
			</li>
		{/each}
		<li class="shrink-0">
			<PhotoAddTiles
				bind:this={addTiles}
				size="strip"
				busy={uploading}
				onfiles={(files) => void itemDetailWorkflow.addPhotos(files)}
			/>
		</li>
	</ul>
	{#if itemDetailWorkflow.photoError}
		<p role="alert" class="mt-xs text-label text-late-red">{itemDetailWorkflow.photoError}</p>
	{:else if device.isMouse && photos.length === 0}
		<p class="mt-xs text-label text-ink-faded">Choose, drop or paste (Ctrl+V) a photo.</p>
	{/if}
</div>

<PhotoViewer
	itemId={item.id}
	{photos}
	{viewingId}
	{thumbnails}
	{pendingId}
	{cropStatus}
	onclose={closeViewer}
	onstep={step}
	onsetprimary={(id) => void setPrimary(id)}
	ondelete={(id) => void remove(id)}
	oncrop={(id) => void startCrop(id)}
/>

{#if cropping?.file}
	<CropRotateEditor
		file={cropping.file}
		onsave={(file) => void saveCrop(file)}
		oncancel={() => (cropping = null)}
	/>
{/if}

<!-- The card's empty photo on touch: the same two tiles as the strip, full size -->
<Sheet bind:open={choosing} title="Add a photo">
	<PhotoAddTiles size="large" busy={uploading} onfiles={chosen} />
</Sheet>
