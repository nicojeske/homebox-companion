<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import type { OpenTileRow } from '$lib/shelf/review';
	import { shelfAnalysis } from '$lib/workflows/shelfAnalysis.svelte';
	import { shelfReview } from '$lib/workflows/shelfReview.svelte';
	import ShelfOpenTileRow from './ShelfOpenTileRow.svelte';

	/**
	 * The tiles that gave no items, above Review's cards (#205). With two or more that couldn't be
	 * read, Retry all reads those again; its progress stays up while they turn into cards.
	 */
	let { rows }: { rows: OpenTileRow[] } = $props();

	const failed = $derived(rows.filter((r) => r.kind === 'failed').length);
</script>

{#if shelfAnalysis.running || failed > 1}
	<div class="flex items-center justify-between gap-md">
		<p class="text-label text-ink-faded" role="status">
			{#if shelfAnalysis.running}
				{shelfAnalysis.done} of {shelfAnalysis.total}
				{shelfAnalysis.total === 1 ? 'tile' : 'tiles'} read
			{:else}
				{failed} tiles couldn't be read
			{/if}
		</p>
		<Button
			variant="line"
			size="sm"
			loading={shelfAnalysis.running}
			onclick={() => void shelfReview.retryFailedTiles()}>Retry all</Button
		>
	</div>
{/if}
{#if rows.length > 0}
	<ul class="space-y-sm" aria-label="Tiles without items">
		{#each rows as row (row.tileId)}
			<ShelfOpenTileRow
				{row}
				busy={shelfAnalysis.reading.includes(row.tileId)}
				onretry={() => void shelfReview.retryTile(row.tileId)}
				onhand={() => void shelfReview.addByHand(row.tileId)}
				onremove={() => shelfReview.removeTile(row.tileId)}
			/>
		{/each}
	</ul>
{/if}
