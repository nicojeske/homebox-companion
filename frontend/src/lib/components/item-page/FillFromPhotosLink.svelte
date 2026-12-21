<script lang="ts">
	import { onMount } from 'svelte';
	import { Images } from 'lucide-svelte';
	import { DASHED_CHIP } from '$lib/components/partStyles';
	import { canFillFromPhotos, fillPhotoCount } from '$lib/utils/photoFill';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { ItemDetail } from '$lib/types';

	/**
	 * "Suggest from photos" (spec #40; DESIGN.md, AI chip: dashed Pencil border, the
	 * Images icon, never sparkles). Shown with a photo to read. While
	 * the AI reads: "Looking at 3 photos…"; with nothing to offer: "Nothing new found"; with no
	 * model set up it is disabled and says why. Values for empty fields appear as pills on the
	 * Details' "+" chips, replacements as struck-through pills under the filled rows; nothing is
	 * saved from here. The page puts it under the item card.
	 */
	interface Props {
		item: ItemDetail;
	}

	let { item }: Props = $props();

	const status = $derived(itemDetailWorkflow.fillStatus);
	const running = $derived(status === 'running');
	const unavailable = $derived(itemDetailWorkflow.aiUnavailable);
	const photos = $derived(fillPhotoCount(item));
	// A run started from the Needs a look block shows its result there.
	const visible = $derived(
		!itemDetailWorkflow.fillInBlock &&
			(canFillFromPhotos(item) || running || itemDetailWorkflow.fillEmpty)
	);

	onMount(() => void itemDetailWorkflow.checkAi());
</script>

{#if visible}
	<div class="flex flex-col items-start gap-xs">
		{#if itemDetailWorkflow.fillEmpty}
			<p class="text-label text-ink-faded" role="status">Nothing new found</p>
		{:else}
			<button
				type="button"
				class={DASHED_CHIP}
				disabled={running || unavailable !== null}
				onclick={() => void itemDetailWorkflow.runFill(photos)}
				aria-describedby={unavailable ? 'fill-unavailable' : undefined}
			>
				<Images size={14} />
				{#if running}
					Looking at {itemDetailWorkflow.fillPhotos}
					{itemDetailWorkflow.fillPhotos === 1 ? 'photo' : 'photos'}…
				{:else}
					Suggest from photos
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
