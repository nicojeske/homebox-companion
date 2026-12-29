<script lang="ts">
	import { Crop, Maximize2, Star, X } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import CropRotateEditor from '$lib/components/photo-edit/CropRotateEditor.svelte';
	import PhotoAddTiles from '$lib/components/photos/PhotoAddTiles.svelte';
	import type { EditState } from '$lib/photos/cropRotate';
	import { device } from '$lib/stores/device.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { getObjectUrl } from '$lib/utils/objectUrl';
	import { imageFiles } from '$lib/utils/photoUpload';
	import type { QuickAddPhoto, QuickAddPhotos } from '$lib/workflows/quickAddPhotos.svelte';
	import type { PhotoCrops } from './fieldsSession';

	/**
	 * The photos on the Quick-add form (spec #42; the big photo, spec #183). Phone: the **big
	 * photo** (the viewed one, primary by default, whole and full width) with its actions (Make
	 * primary, Crop & rotate, Remove), then a strip of thumbnails ending in the add tiles; a tap on
	 * a thumbnail shows it big. Once the AI has read the photos the big photo shrinks into its
	 * thumbnail (`photos.small`), which a tap undoes. No photos: the add tiles at full size. Wide:
	 * a drop zone ("Drop photos, paste (Ctrl+V) or choose files") with the primary large, Crop &
	 * rotate on it, and the thumbnails below; a tap on one makes it primary. The first photo is
	 * primary. Ctrl+V works anywhere on the form (the view listens). Uploading is the workflow's
	 * job, after Save. With `crops` (a several-things shelf card) Crop & rotate starts from the last
	 * crop of the whole photo, and Use whole photo beside it takes the crop back.
	 */
	let { photos, crops = null }: { photos: QuickAddPhotos; crops?: PhotoCrops | null } = $props();

	let dragging = $state(false);
	let note = $state<string | null>(null);
	/** The photo shown big on the phone; gone (removed) or unset, the primary. */
	let viewedId = $state<string | null>(null);
	/** The photo open in Crop & rotate: the file the editor works on and where it starts. */
	let editing = $state.raw<{
		photo: QuickAddPhoto;
		file: File;
		edit: EditState | null;
	} | null>(null);

	const viewedIndex = $derived(
		Math.max(
			0,
			photos.items.findIndex((p) => p.id === viewedId)
		)
	);
	const viewed = $derived(photos.items[viewedIndex]);
	/** The big photo is showing (phone). */
	const big = $derived(!photos.small);

	function showBig(photo: QuickAddPhoto): void {
		viewedId = photo.id;
		photos.enlarge();
	}

	function add(files: Iterable<File>): void {
		const skipped = photos.add(files);
		note =
			skipped > 0 ? `${skipped} ${skipped === 1 ? 'file was' : 'files were'} not an image` : null;
	}

	function ondrop(event: DragEvent): void {
		event.preventDefault();
		dragging = false;
		add(imageFiles(Array.from(event.dataTransfer?.files ?? [])).images);
	}

	async function edit(photo: QuickAddPhoto): Promise<void> {
		const source = crops ? await crops.source(photo) : { file: photo.file, edit: null };
		if (source) editing = { photo, ...source };
		else showToast("Couldn't open the shelf photo", 'error');
	}

	/** Crop & rotate saved: the copy takes the photo's place (and primary), and stays in view. */
	function saved(file: File, edited: EditState): void {
		const photo = editing?.photo;
		editing = null;
		if (!photo) return;
		const wasViewed = viewed?.id === photo.id;
		const id = crops ? crops.save(photo, file, edited) : photos.replace(photo.id, file);
		if (id && wasViewed) viewedId = id;
	}

	async function useWhole(photo: QuickAddPhoto): Promise<void> {
		const id = await crops?.useWhole(photo);
		if (id) viewedId = id;
		// Gone after a second tap: the first one already did it.
		else if (photos.items.some((p) => p.id === photo.id))
			showToast("Couldn't open the shelf photo", 'error');
	}

	const name = (photo: QuickAddPhoto, index: number) => `photo ${index + 1} (${photo.file.name})`;
</script>

{#snippet primaryBadge()}
	<span
		class="pointer-events-none absolute bottom-xs left-xs inline-flex items-center gap-xs rounded-control bg-card-stock px-xs text-caption font-semibold text-ink"
	>
		<Star size={12} aria-hidden="true" />Primary
	</span>
{/snippet}

{#snippet notUploaded()}
	<span
		class="pointer-events-none absolute inset-x-xs top-xs rounded-control bg-card-stock px-xs text-caption text-late-red"
		>Not uploaded</span
	>
{/snippet}

{#snippet removeButton(photo: QuickAddPhoto, index: number, place: string)}
	<button
		type="button"
		aria-label="Remove {name(photo, index)}"
		class="absolute {place} grid size-touch place-items-center {FOCUS_RING}"
		onclick={() => photos.removeUndoably(photo.id)}
	>
		<span class="grid size-6 place-items-center rounded-full border border-card-edge bg-card-stock">
			<X size={14} aria-hidden="true" />
		</span>
	</button>
{/snippet}

{#snippet cropButtons(photo: QuickAddPhoto)}
	<Button variant="line" size="sm" onclick={() => void edit(photo)}>
		<Crop size={16} aria-hidden="true" />Crop & rotate
	</Button>
	{#if crops?.isCrop(photo)}
		<Button variant="line" size="sm" onclick={() => void useWhole(photo)}>Use whole photo</Button>
	{/if}
{/snippet}

<!-- Phone: a tap shows the photo big. Wide: a tap makes it primary. -->
{#snippet thumb(photo: QuickAddPhoto, index: number)}
	{@const marked = device.isWide ? index === 0 : big && photo === viewed}
	<li class="relative size-20 shrink-0">
		<button
			type="button"
			aria-label={device.isWide
				? index === 0
					? `Primary ${name(photo, index)}`
					: `Make ${name(photo, index)} primary`
				: `Show ${name(photo, index)}${index === 0 ? ', primary' : ''}`}
			aria-pressed={marked}
			class="block size-full overflow-hidden rounded-control border {marked
				? 'border-2 border-ink'
				: 'border-card-edge'} {photo.failed ? 'border-dashed' : ''} {FOCUS_RING}"
			onclick={() => (device.isWide ? photos.makePrimary(photo.id) : showBig(photo))}
		>
			<img src={getObjectUrl(photo.file)} alt="" class="size-full object-cover" />
		</button>
		{#if index === 0}{@render primaryBadge()}{/if}
		{#if photo.failed}{@render notUploaded()}{/if}
		{#if !device.isWide && !big && photo === viewed}
			<span
				class="pointer-events-none absolute right-xs top-xs grid size-6 place-items-center rounded-control bg-card-stock text-ink"
			>
				<Maximize2 size={14} aria-hidden="true" />
			</span>
		{/if}
		{#if device.isWide}{@render removeButton(photo, index, '-right-xs -top-xs')}{/if}
	</li>
{/snippet}

{#if device.isWide}
	<div class="flex flex-col gap-sm" data-testid="photo-column">
		<div
			role="group"
			aria-label="Photos"
			class="grid aspect-square place-items-center rounded-card border border-dashed p-md text-center {dragging
				? 'border-ink bg-card-stock'
				: 'border-ink-pencil'}"
			ondragover={(e) => {
				e.preventDefault();
				dragging = true;
			}}
			ondragleave={() => (dragging = false)}
			{ondrop}
		>
			{#if photos.primary}
				<img
					src={getObjectUrl(photos.primary.file)}
					alt=""
					class="max-h-full max-w-full rounded-control object-contain"
				/>
			{:else}
				<PhotoAddTiles size="large" onfiles={add}>
					{#snippet choose(open)}
						<button type="button" class="text-label text-ink-faded {FOCUS_RING}" onclick={open}>
							Drop photos, paste (Ctrl+V) or choose files
						</button>
					{/snippet}
				</PhotoAddTiles>
			{/if}
		</div>
		{#if photos.primary}
			{@const primary = photos.primary}
			<div class="flex flex-wrap gap-sm">
				{@render cropButtons(primary)}
			</div>
		{/if}
		{#if photos.items.length > 0}
			<ul class="flex flex-wrap gap-sm" aria-label="Photos">
				{#each photos.items as photo, index (photo.id)}
					{@render thumb(photo, index)}
				{/each}
				<li class="shrink-0"><PhotoAddTiles size="thumb" onfiles={add} /></li>
			</ul>
		{/if}
		{#if note}<p class="text-caption text-ink-faded" role="status">{note}</p>{/if}
	</div>
{:else}
	<div class="flex flex-col gap-sm" data-testid="photo-column">
		{#if viewed}
			{#if big}
				<div
					class="relative aspect-[4/3] w-full overflow-hidden rounded-card border border-card-edge"
					data-testid="big-photo"
				>
					<img
						src={getObjectUrl(viewed.file)}
						alt="Photo {viewedIndex + 1} ({viewed.file.name})"
						class="size-full object-contain"
					/>
					{#if viewedIndex === 0}{@render primaryBadge()}{/if}
					{#if viewed.failed}{@render notUploaded()}{/if}
					{@render removeButton(viewed, viewedIndex, 'right-0 top-0')}
				</div>
				<div class="flex flex-wrap gap-sm">
					{#if viewedIndex > 0}
						<Button
							variant="line"
							size="sm"
							onclick={() => viewed && photos.makePrimary(viewed.id)}
						>
							<Star size={16} aria-hidden="true" />Make primary
						</Button>
					{/if}
					{@render cropButtons(viewed)}
				</div>
			{/if}
			<ul class="flex gap-sm overflow-x-auto py-xs" aria-label="Photos">
				{#each photos.items as photo, index (photo.id)}
					{@render thumb(photo, index)}
				{/each}
				<li class="shrink-0"><PhotoAddTiles size="thumb" onfiles={add} /></li>
			</ul>
		{:else}
			<PhotoAddTiles size="large" onfiles={add} />
		{/if}
		{#if note}<p class="text-caption text-ink-faded" role="status">{note}</p>{/if}
	</div>
{/if}

{#if editing}
	<CropRotateEditor
		file={editing.file}
		edit={editing.edit}
		onsave={saved}
		oncancel={() => (editing = null)}
	/>
{/if}
