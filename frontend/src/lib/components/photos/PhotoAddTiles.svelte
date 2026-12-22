<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Camera, Images, LoaderCircle, Plus } from 'lucide-svelte';
	import { STRIP_TILE_PX } from '$lib/components/gallery';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { device } from '$lib/stores/device.svelte';

	/**
	 * The add-photo control (spec #183, Camera and Gallery tiles). Touch: Camera (one shot) and
	 * Gallery (several). Mouse: one choose-files button. The consumer wraps it (an `<li>` in a
	 * strip) and takes the files; the inputs reset, so the same file can be picked again.
	 */
	interface Props {
		onfiles: (files: File[]) => void;
		disabled?: boolean;
		/** Shows a spinner and disables the tiles. */
		busy?: boolean;
		/** `thumb`: 80px tiles; `strip`: the item card strip's size; `large`: fill the width. */
		size?: 'thumb' | 'strip' | 'large';
		/** The mouse button, in place of the tile. */
		choose?: Snippet<[open: () => void]>;
	}

	let { onfiles, disabled = false, busy = false, size = 'thumb', choose }: Props = $props();

	let cameraInput = $state<HTMLInputElement | null>(null);
	let filesInput = $state<HTMLInputElement | null>(null);

	/** Open the camera (touch) or the file picker (mouse). */
	export function open(): void {
		(device.isTouch ? cameraInput : filesInput)?.click();
	}

	function chosen(event: Event): void {
		const input = event.currentTarget as HTMLInputElement;
		const files = Array.from(input.files ?? []);
		input.value = '';
		if (files.length > 0) onfiles(files);
	}

	const sizeClasses = $derived(
		{
			thumb: 'size-20 shrink-0',
			strip: 'shrink-0',
			large: device.isTouch ? 'aspect-square flex-1' : 'aspect-video flex-1',
		}[size]
	);
	const iconSize = $derived(size === 'large' ? 32 : 20);
</script>

{#snippet tile(label: string, Icon: typeof Plus, onclick: () => void, name?: string)}
	<button
		type="button"
		class="flex flex-col items-center justify-center gap-xs rounded-tag border border-dashed border-ink-pencil text-ink-faded transition-colors hover:border-ink-faded hover:text-ink disabled:opacity-60 {busy
			? 'disabled:cursor-wait'
			: 'disabled:cursor-not-allowed'} {FOCUS_RING} {sizeClasses}"
		style={size === 'strip' ? `width: ${STRIP_TILE_PX}px; height: ${STRIP_TILE_PX}px;` : undefined}
		disabled={disabled || busy}
		aria-label={busy ? 'Adding photo…' : name}
		{onclick}
	>
		{#if busy}
			<LoaderCircle size={iconSize} class="animate-spin" aria-hidden="true" />
		{:else}
			<Icon size={iconSize} aria-hidden="true" />
		{/if}
		{#if label}<span class="text-caption">{label}</span>{/if}
	</button>
{/snippet}

{#if device.isTouch}
	<div class="flex gap-sm" class:w-full={size === 'large'}>
		{@render tile('Camera', Camera, () => cameraInput?.click())}
		{@render tile('Gallery', Images, () => filesInput?.click())}
	</div>
	<input
		bind:this={cameraInput}
		type="file"
		accept="image/*"
		capture="environment"
		class="hidden"
		onchange={chosen}
	/>
{:else if choose}
	{@render choose(open)}
{:else}
	<div class="flex" class:w-full={size === 'large'}>
		{@render tile(size === 'strip' ? '' : 'Add photo', Plus, open, 'Add a photo')}
	</div>
{/if}
<input
	bind:this={filesInput}
	type="file"
	accept="image/*"
	multiple
	class="hidden"
	onchange={chosen}
/>
