<script lang="ts">
	import { Hourglass } from 'lucide-svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import type { WaitingRow } from '$lib/workflows/moveTask.svelte';

	/**
	 * One item scanned before any Destination (Move task, "Waiting for a destination"): the same
	 * card as a log row, an hourglass instead of Undo. Nothing has been written.
	 */
	interface Props {
		row: WaitingRow;
	}

	let { row }: Props = $props();
</script>

<li
	data-testid="waiting-row"
	class="-mt-hairline flex items-center gap-md rounded-card border border-card-edge bg-card-stock px-md py-sm first:mt-0"
>
	<ItemPhoto src={thumbnailUrl(row.itemId, row.photoId)} alt={row.name} size="entry" />
	<div class="min-w-0 flex-1">
		<p class="truncate font-record text-typed-entry text-ink">{row.name}</p>
		<p class="font-interface text-label text-ink-faded">waiting for a destination</p>
	</div>
	<Hourglass size={18} class="shrink-0 text-ink-faded" aria-label="Waiting" />
</li>
