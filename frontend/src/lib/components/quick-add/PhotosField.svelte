<script lang="ts">
	import { Camera, Star, X } from 'lucide-svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { device } from '$lib/stores/device.svelte';
	import { getObjectUrl } from '$lib/utils/objectUrl';
	import { imageFiles } from '$lib/utils/photoUpload';
	import type { QuickAddPhoto, QuickAddPhotos } from '$lib/workflows/quickAddPhotos.svelte';

	/**
	 * The photos on the Quick-add form (spec #42). Phone: a row of thumbnails ending in a Photo
	 * tile (the system picker offers the camera or the gallery). Wide: a drop zone ("Drop photos,
	 * paste (Ctrl+V) or choose files") with the primary large and the thumbnails below. The first
	 * photo is primary; a tap on another makes it primary; each has a remove button. Ctrl+V works
	 * anywhere on the form (the view listens). Uploading is the workflow's job, after Save.
	 */
	let { photos }: { photos: QuickAddPhotos } = $props();

	let input = $state<HTMLInputElement | null>(null);
	let dragging = $state(false);
	let note = $state<string | null>(null);

	function add(files: Iterable<File>): void {
		const skipped = photos.add(files);
		note =
			skipped > 0 ? `${skipped} ${skipped === 1 ? 'file was' : 'files were'} not an image` : null;
	}

	function onpick(event: Event): void {
		const el = event.currentTarget as HTMLInputElement;
		const files = Array.from(el.files ?? []);
		el.value = '';
		add(files);
	}

	function ondrop(event: DragEvent): void {
		event.preventDefault();
		dragging = false;
		add(imageFiles(Array.from(event.dataTransfer?.files ?? [])).images);
	}

	const name = (photo: QuickAddPhoto, index: number) => `photo ${index + 1} (${photo.file.name})`;
</script>

{#snippet thumb(photo: QuickAddPhoto, index: number, size: string)}
	<li class="relative shrink-0 {size}">
		<button
			type="button"
			aria-label={index === 0
				? `Primary ${name(photo, index)}`
				: `Make ${name(photo, index)} primary`}
			aria-pressed={index === 0}
			class="block size-full overflow-hidden rounded-control border {index === 0
				? 'border-2 border-ink'
				: 'border-card-edge'} {photo.failed ? 'border-dashed' : ''} {FOCUS_RING}"
			onclick={() => photos.makePrimary(photo.id)}
		>
			<img src={getObjectUrl(photo.file)} alt="" class="size-full object-cover" />
		</button>
		{#if index === 0}
			<span
				class="pointer-events-none absolute bottom-xs left-xs inline-flex items-center gap-xs rounded-control bg-card-stock px-xs text-caption font-semibold text-ink"
			>
				<Star size={12} aria-hidden="true" />Primary
			</span>
		{/if}
		{#if photo.failed}
			<span
				class="pointer-events-none absolute inset-x-xs top-xs rounded-control bg-card-stock px-xs text-caption text-late-red"
				>Not uploaded</span
			>
		{/if}
		<button
			type="button"
			aria-label="Remove {name(photo, index)}"
			class="absolute -right-xs -top-xs grid size-touch place-items-center {FOCUS_RING}"
			onclick={() => photos.remove(photo.id)}
		>
			<span
				class="grid size-6 place-items-center rounded-full border border-card-edge bg-card-stock"
			>
				<X size={14} aria-hidden="true" />
			</span>
		</button>
	</li>
{/snippet}

<input
	bind:this={input}
	type="file"
	accept="image/*,.heic,.heif"
	multiple
	class="hidden"
	data-testid="photo-input"
	onchange={onpick}
/>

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
				<button
					type="button"
					class="text-label text-ink-faded {FOCUS_RING}"
					onclick={() => input?.click()}
				>
					Drop photos, paste (Ctrl+V) or choose files
				</button>
			{/if}
		</div>
		{#if photos.items.length > 0}
			<ul class="flex flex-wrap gap-sm" aria-label="Photos">
				{#each photos.items as photo, index (photo.id)}
					{@render thumb(photo, index, 'size-20')}
				{/each}
				<li class="shrink-0">
					<button
						type="button"
						class="grid size-20 place-items-center rounded-control border border-dashed border-ink-pencil text-label text-ink-faded {FOCUS_RING}"
						onclick={() => input?.click()}>Add</button
					>
				</li>
			</ul>
		{/if}
		{#if note}<p class="text-caption text-ink-faded" role="status">{note}</p>{/if}
	</div>
{:else}
	<div class="flex flex-col gap-xs" data-testid="photo-column">
		<ul class="flex gap-sm overflow-x-auto py-xs" aria-label="Photos">
			{#each photos.items as photo, index (photo.id)}
				{@render thumb(photo, index, 'size-20')}
			{/each}
			<li class="shrink-0">
				<button
					type="button"
					class="flex size-20 flex-col items-center justify-center gap-xs rounded-control border border-dashed border-ink-pencil text-label text-ink-faded {FOCUS_RING}"
					onclick={() => input?.click()}
				>
					<Camera size={20} aria-hidden="true" />Photo
				</button>
			</li>
		</ul>
		{#if note}<p class="text-caption text-ink-faded" role="status">{note}</p>{/if}
	</div>
{/if}
