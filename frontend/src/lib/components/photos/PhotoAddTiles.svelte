<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Camera, Images, LoaderCircle, Plus } from 'lucide-svelte';
	import { FOCUS_RING, type PartIcon } from '$lib/components/partStyles';
	import CameraInput from './CameraInput.svelte';
	import { device } from '$lib/stores/device.svelte';

	/**
	 * The add-photo control (spec #183, Camera and Gallery tiles). Touch: Camera (one shot) and
	 * Gallery (several). Mouse: one choose-files button. A camera shot goes through Crop & rotate
	 * first (`CameraInput`); gallery photos are handed over as they are. The consumer wraps it (an
	 * `<li>` in a strip) and takes the files; the inputs reset, so the same file can be picked again.
	 */
	interface Props {
		onfiles: (files: File[]) => void;
		disabled?: boolean;
		/** Shows a spinner and disables the tiles. */
		busy?: boolean;
		/** `thumb`: 80px tiles; `strip`: the item card strip's 56px; `large`: fill the width. */
		size?: 'thumb' | 'strip' | 'large';
		/** The mouse button, in place of the tile. */
		choose?: Snippet<[open: () => void]>;
	}

	let { onfiles, disabled = false, busy = false, size = 'thumb', choose }: Props = $props();

	/** Photos only, HEIC included (an iPhone's own format, which some browsers don't list as image/*). */
	const ACCEPT = 'image/*,.heic,.heif';

	let camera = $state<CameraInput | null>(null);
	let filesInput = $state<HTMLInputElement | null>(null);

	/** Open the camera (touch) or the file picker (mouse). */
	export function open(): void {
		if (device.isTouch) camera?.open();
		else filesInput?.click();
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
			strip: 'size-14 shrink-0',
			large: device.isTouch ? 'aspect-square flex-1' : 'aspect-video flex-1',
		}[size]
	);
	const iconSize = $derived(size === 'large' ? 32 : 20);
</script>

{#snippet tile(label: string, Icon: PartIcon, onclick: () => void, name?: string)}
	<button
		type="button"
		class="flex flex-col items-center justify-center gap-xs rounded-tag border border-dashed border-ink-pencil text-ink-faded transition-colors hover:border-ink-faded hover:text-ink disabled:opacity-50 {busy
			? 'disabled:cursor-wait'
			: 'disabled:cursor-not-allowed'} {FOCUS_RING} {sizeClasses}"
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
		{@render tile('Camera', Camera, () => camera?.open())}
		{@render tile('Gallery', Images, () => filesInput?.click())}
	</div>
	<CameraInput bind:this={camera} accept={ACCEPT} onphoto={(photo) => onfiles([photo])} />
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
	accept={ACCEPT}
	multiple
	class="hidden"
	onchange={chosen}
/>
