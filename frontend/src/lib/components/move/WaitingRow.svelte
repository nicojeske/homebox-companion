<script lang="ts">
	import { Hourglass, X } from 'lucide-svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import type { WaitingRow } from '$lib/workflows/moveTask.svelte';

	/**
	 * One item scanned before any Destination (Move task, "Waiting for a destination"): the same
	 * card as a log row, with an hourglass on its sub-line and a ✕ that takes it off the list
	 * instead of Undo. Nothing has been written.
	 */
	interface Props {
		row: WaitingRow;
		onremove: () => void;
	}

	let { row, onremove }: Props = $props();
</script>

<li
	data-testid="waiting-row"
	class="-mt-hairline flex items-center gap-md rounded-card border border-card-edge bg-card-stock px-md py-sm first:mt-0"
>
	<ItemPhoto src={thumbnailUrl(row.itemId, row.photoId)} alt={row.name} size="entry" />
	<div class="min-w-0 flex-1">
		<p class="line-clamp-2 break-words font-record text-typed-entry text-ink">{row.name}</p>
		<p class="flex items-center gap-xs font-interface text-label text-ink-faded">
			<Hourglass size={12} class="shrink-0" aria-hidden="true" /> waiting for a destination
		</p>
	</div>
	<button
		type="button"
		onclick={onremove}
		aria-label="Take {row.name} off the list"
		class="-mr-sm grid min-h-touch min-w-touch shrink-0 place-items-center rounded-control text-ink-faded {FOCUS_RING}"
	>
		<X size={18} aria-hidden="true" />
	</button>
</li>
