<script lang="ts">
	/**
	 * Takes a photo for the open item: Camera and Gallery tiles under the label on touch, a line
	 * Button with the label that opens a file picker on a mouse device. The workflow uploads it
	 * and, for an item without photos, runs the Photo fix on it.
	 */
	import Button from '$lib/components/Button.svelte';
	import PhotoAddTiles from '$lib/components/photos/PhotoAddTiles.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';

	interface Props {
		/** The mouse button's text; on touch the line above the pair of tiles. */
		label: string;
	}

	let { label }: Props = $props();

	const labelId = $props.id();

	const uploading = $derived(itemDetailWorkflow.photosUploading);
</script>

<div
	role="group"
	aria-label={device.isTouch ? undefined : label}
	aria-labelledby={device.isTouch ? labelId : undefined}
	class={device.isTouch ? 'flex w-full flex-col gap-xs' : 'flex items-center gap-sm'}
>
	{#if device.isTouch}
		<p id={labelId} class="text-label text-ink-faded">{label}</p>
	{/if}
	<PhotoAddTiles
		busy={uploading}
		onfiles={(files) => void itemDetailWorkflow.addPhotos(files, { photoFix: true })}
	>
		{#snippet choose(open)}
			<Button variant="line" size="sm" loading={uploading} disabled={uploading} onclick={open}
				>{label}</Button
			>
		{/snippet}
	</PhotoAddTiles>
</div>
