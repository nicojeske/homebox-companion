<script lang="ts">
	/**
	 * A named way to add a photo: Camera and Gallery tiles under the label on touch, a line Button
	 * with the label that opens a file picker on a mouse device.
	 */
	import Button from '$lib/components/Button.svelte';
	import PhotoAddTiles from '$lib/components/photos/PhotoAddTiles.svelte';
	import { device } from '$lib/stores/device.svelte';

	interface Props {
		/** The mouse button's text; on touch the line above the pair of tiles. */
		label: string;
		/** A photo is uploading. */
		busy?: boolean;
		onfiles: (files: File[]) => void;
	}

	let { label, busy = false, onfiles }: Props = $props();

	const labelId = $props.id();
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
	<PhotoAddTiles {busy} {onfiles}>
		{#snippet choose(open)}
			<Button variant="line" size="sm" loading={busy} disabled={busy} onclick={open}>{label}</Button
			>
		{/snippet}
	</PhotoAddTiles>
</div>
