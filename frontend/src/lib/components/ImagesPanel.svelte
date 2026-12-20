<script lang="ts">
	import { onMount } from 'svelte';
	import { slide } from 'svelte/transition';
	import { showToast } from '$lib/stores/ui.svelte';
	import { createObjectUrlManager } from '$lib/utils/objectUrl';
	import { Camera, Upload, ChevronDown, ImageIcon, X, SquarePen } from 'lucide-svelte';

	interface Props {
		images: File[];
		customThumbnail?: string;
		onCustomThumbnailClear?: () => void;
		expanded: boolean;
		onToggle: () => void;
		/** Maximum file size in MB (default: 10) */
		maxFileSizeMb?: number;
		/** Maximum number of images (optional, no limit if not provided) */
		maxImages?: number;
	}

	let {
		images = $bindable(),
		customThumbnail,
		onCustomThumbnailClear,
		expanded,
		onToggle,
		maxFileSizeMb = 10,
		maxImages,
	}: Props = $props();

	let fileInput: HTMLInputElement;
	let cameraInput: HTMLInputElement;

	// Object URL manager for cleanup
	const urlManager = createObjectUrlManager();

	// Sync object URLs when images change (cleanup removed files only)
	$effect(() => {
		urlManager.sync(images);
	});

	// Validate props on mount and cleanup URLs on unmount
	onMount(() => {
		if (maxFileSizeMb <= 0) {
			throw new Error('maxFileSizeMb must be positive');
		}
		if (maxImages !== undefined && maxImages < 0) {
			throw new Error('maxImages must be non-negative');
		}
		return () => urlManager.cleanup();
	});

	function handleAddImages(e: Event) {
		const input = e.target as HTMLInputElement;
		if (!input.files) return;

		for (const file of Array.from(input.files)) {
			// Check max images limit if provided
			if (maxImages !== undefined && images.length >= maxImages) {
				showToast(`Maximum ${maxImages} images allowed`, 'warning');
				break;
			}

			// Check file size
			if (file.size > maxFileSizeMb * 1024 * 1024) {
				showToast(`${file.name} is too large (max ${maxFileSizeMb}MB)`, 'warning');
				continue;
			}
			images = [...images, file];
		}
		input.value = '';
	}

	function removeImage(index: number) {
		images = images.filter((_, i) => i !== index);
		// If removing the primary image (index 0) and there's a custom thumbnail, clear it
		if (index === 0 && customThumbnail && onCustomThumbnailClear) {
			onCustomThumbnailClear();
		}
	}

	function getThumbnailUrl(file: File, index: number): string {
		// Show custom thumbnail for the first image if it exists
		if (index === 0 && customThumbnail) {
			return customThumbnail;
		}
		return urlManager.getUrl(file);
	}
</script>

<!-- Reusable snippet for Camera/Upload buttons to avoid duplication -->
{#snippet addPhotoButtons()}
	<div class="flex gap-2">
		<button
			type="button"
			class="flex min-h-touch flex-1 items-center justify-center gap-2 rounded-control border border-dashed border-ink-pencil px-md py-sm transition-colors hover:border-ink-faded hover:bg-oak-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
			onclick={() => cameraInput.click()}
		>
			<Camera class="text-ink-faded" size={16} />
			<span class="font-interface text-label font-medium text-ink-faded">Camera</span>
		</button>
		<button
			type="button"
			class="flex min-h-touch flex-1 items-center justify-center gap-2 rounded-control border border-dashed border-ink-pencil px-md py-sm transition-colors hover:border-ink-faded hover:bg-oak-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
			onclick={() => fileInput.click()}
		>
			<Upload class="text-ink-faded" size={16} />
			<span class="font-interface text-label font-medium text-ink-faded">Upload</span>
		</button>
	</div>
{/snippet}

<input
	type="file"
	accept="image/jpeg,image/png,image/jpg,image/webp,image/heic,image/heif"
	multiple
	bind:this={fileInput}
	onchange={handleAddImages}
	class="hidden"
/>
<input
	type="file"
	accept="image/jpeg,image/png,image/jpg,image/webp,image/heic,image/heif"
	capture="environment"
	multiple
	bind:this={cameraInput}
	onchange={handleAddImages}
	class="hidden"
/>

<div class="border-t border-card-edge pt-lg">
	<button
		type="button"
		class="mb-md flex min-h-touch w-full items-center gap-sm font-interface text-label text-ink-faded transition-colors hover:text-ink"
		onclick={onToggle}
	>
		<ChevronDown class="transition-transform {expanded ? 'rotate-180' : ''}" size={16} />
		<span class="font-medium">Attached Photos</span>
		{#if images.length > 0}
			<span
				class="ml-auto rounded-tag bg-oak-raised px-sm py-hairline font-record text-caption tabular-nums text-ink-faded"
				>{images.length}</span
			>
		{/if}
	</button>

	{#if expanded}
		<div transition:slide={{ duration: 200 }}>
			{#if images.length > 0}
				<!-- Has images: show gallery strip -->
				<div class="mb-md flex items-center gap-sm">
					<ImageIcon class="text-ink-faded" size={16} />
					<span class="font-interface text-label font-medium text-ink">
						{images.length} photo{images.length !== 1 ? 's' : ''}
					</span>
				</div>

				<!-- Thumbnail gallery -->
				<div class="scrollbar-thin -mx-1 flex gap-sm overflow-x-auto px-xs pb-sm">
					{#each images as img, index (`${img.name}-${img.size}-${index}`)}
						<div
							class="group relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-tag bg-tab-ledge"
						>
							<img
								src={getThumbnailUrl(img, index)}
								alt="Photo {index + 1}"
								class="h-full w-full object-cover"
							/>
							<button
								type="button"
								class="absolute right-xs top-xs flex h-6 w-6 items-center justify-center rounded-round bg-black/70 opacity-0 transition-all after:absolute after:-inset-[10px] after:content-[''] hover:bg-late-red focus-visible:opacity-100 group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100"
								aria-label="Remove image"
								onclick={() => removeImage(index)}
							>
								<X class="text-white" size={14} strokeWidth={2.5} />
							</button>
							<div
								class="absolute bottom-xs left-xs rounded-tag bg-black/60 px-[6px] py-hairline font-interface text-caption font-medium text-white"
							>
								{#if index === 0}
									{#if customThumbnail}
										<span class="flex items-center gap-0.5">
											<SquarePen size={10} />
											Edited
										</span>
									{:else}
										Primary
									{/if}
								{:else}
									{index + 1}
								{/if}
							</div>
						</div>
					{/each}
				</div>

				<!-- Add more buttons below gallery -->
				<div class="mt-sm">
					{@render addPhotoButtons()}
				</div>
			{:else}
				<!-- Empty state: compact add buttons (same style as when photos exist) -->
				<p class="mb-sm font-interface text-caption text-ink-faded">
					Add labels, serial numbers, different angles
				</p>
				{@render addPhotoButtons()}
			{/if}
		</div>
	{/if}
</div>
