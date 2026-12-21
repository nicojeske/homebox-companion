<script lang="ts">
	/**
	 * A line Button that takes a photo for the open item: the camera on touch, a file picker on
	 * a mouse device. The workflow uploads it and, for an item without photos, runs the Photo fix on it.
	 */
	import Button from '$lib/components/Button.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';

	interface Props {
		label: string;
	}

	let { label }: Props = $props();

	let input = $state<HTMLInputElement | null>(null);

	function chosen(event: Event): void {
		const el = event.currentTarget as HTMLInputElement;
		const files = Array.from(el.files ?? []);
		el.value = ''; // the same file can be chosen again
		if (files.length > 0) void itemDetailWorkflow.addPhotos(files, { photoFix: true });
	}
</script>

<Button
	variant="line"
	size="sm"
	loading={itemDetailWorkflow.photosUploading}
	disabled={itemDetailWorkflow.photosUploading}
	onclick={() => input?.click()}>{label}</Button
>
<input
	bind:this={input}
	type="file"
	accept="image/*"
	capture={device.isTouch ? 'environment' : undefined}
	class="hidden"
	onchange={chosen}
/>
