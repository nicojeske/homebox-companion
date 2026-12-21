<script lang="ts">
	import { onMount } from 'svelte';
	import { Images } from 'lucide-svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { canFillFromPhotos, fillPhotoCount } from '$lib/utils/photoFill';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { ItemDetail } from '$lib/types';

	/**
	 * "Fill empty fields from photos" (spec #40; DESIGN.md, AI chip: dashed Pencil border, the
	 * Images icon, never sparkles). Shown only with a photo and an empty field it can fill. While
	 * the AI reads: "Looking at 3 photos…"; with nothing to offer: "Nothing new found"; with no
	 * model set up it is disabled and says why. The values it finds appear as pills on the
	 * Details' "+" chips; nothing is saved from here.
	 */
	interface Props {
		item: ItemDetail;
	}

	let { item }: Props = $props();

	const status = $derived(itemDetailWorkflow.fillStatus);
	const running = $derived(status === 'running');
	const unavailable = $derived(itemDetailWorkflow.aiUnavailable);
	const photos = $derived(fillPhotoCount(item));
	const visible = $derived(canFillFromPhotos(item) || running || itemDetailWorkflow.fillEmpty);

	onMount(() => void itemDetailWorkflow.checkAi());
</script>

{#if visible}
	<div class="flex flex-col items-start gap-xs pb-sm pt-md">
		{#if itemDetailWorkflow.fillEmpty}
			<p class="text-label text-ink-faded" role="status">Nothing new found</p>
		{:else}
			<button
				type="button"
				class="relative inline-flex min-h-9 items-center gap-xs rounded-control border border-dashed border-ink-pencil px-md text-label font-medium text-ink-faded transition-colors enabled:hover:text-ink disabled:opacity-60 {FOCUS_RING} {TOUCH_HIT_AREA}"
				disabled={running || unavailable !== null}
				onclick={() => void itemDetailWorkflow.runFill(photos)}
				aria-describedby={unavailable ? 'fill-unavailable' : undefined}
			>
				<Images size={14} />
				{#if running}
					Looking at {itemDetailWorkflow.fillPhotos}
					{itemDetailWorkflow.fillPhotos === 1 ? 'photo' : 'photos'}…
				{:else}
					Fill empty fields from photos
				{/if}
			</button>
		{/if}
		{#if unavailable}
			<p id="fill-unavailable" class="text-caption text-ink-pencil">{unavailable}</p>
		{:else if status === 'failed'}
			<p role="alert" class="text-label text-late-red">Could not read the photos. Try again.</p>
		{/if}
	</div>
{/if}
