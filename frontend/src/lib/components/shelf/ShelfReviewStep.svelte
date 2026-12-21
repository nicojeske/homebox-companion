<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { cardRows, itemsHeading, tileNotices } from '$lib/shelf/review';
	import { removeTile } from '$lib/shelf/tiles';
	import { shelfAnalysis } from '$lib/workflows/shelfAnalysis.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import ShelfCardRow from './ShelfCardRow.svelte';
	import ShelfSubmitBar from './ShelfSubmitBar.svelte';
	import { shelfSubmit } from '$lib/workflows/shelfSubmit.svelte';
	import { openDone } from '$lib/shelf/navigate';

	/**
	 * Review (spec #46): the card list, with a notice on top for each tile that failed (Retry,
	 * Remove) or found nothing (Remove). The rest of Review is usable beside a failed tile.
	 * Later tickets add to it: Left out and Put back (#172), the card form (#173), Submit all and
	 * Print n (#171, #179), duplicates (#177, #178): they pass `onopen` / `onleaveout` to the
	 * rows and add their parts to the list.
	 */
	const record = $derived(shelfSession.record);
	const rows = $derived(record ? cardRows(record, (id) => locationStore.pathOf(id) ?? null) : []);
	const notices = $derived(record ? tileNotices(record) : []);
	const path = $derived(
		shelfSession.location ? (locationStore.pathOf(shelfSession.location) ?? null) : null
	);

	async function retry(tileId: string): Promise<void> {
		const result = await shelfAnalysis.retry(tileId);
		if (result === 'failed') showToast("That tile still couldn't be read.", 'warning');
	}

	function setName(cardId: string, name: string): void {
		shelfSession.update((r) => {
			const card = r.cards.find((c) => c.id === cardId);
			if (card) card.form.fields.name = { value: name, source: null, pills: [] };
		});
	}

	async function retryPhotos(cardId: string): Promise<void> {
		if ((await shelfSubmit.retryPhotos(cardId)) === 'done') await openDone();
	}

	function remove(tileId: string): void {
		let photos: string[] = [];
		shelfSession.update((r) => {
			photos = removeTile(r, tileId);
		});
		void shelfSession.removePhotos(photos);
	}
</script>

<div class="space-y-lg font-interface text-ink">
	{#if notices.length > 0}
		<ul class="space-y-sm">
			{#each notices as notice (notice.tileId)}
				<li
					class="flex flex-wrap items-center gap-x-md gap-y-xs rounded-card border p-gutter text-label {notice.kind ===
					'failed'
						? 'border-late-red text-late-red'
						: 'border-card-edge text-ink-faded'}"
					role={notice.kind === 'failed' ? 'alert' : undefined}
				>
					<span class="flex-1">
						{#if notice.kind === 'failed'}
							Tile {notice.position} couldn't be read
						{:else}
							Tile {notice.position}: nothing found
						{/if}
					</span>
					{#if notice.kind === 'failed'}
						<Button
							variant="line"
							size="sm"
							loading={shelfAnalysis.retrying.includes(notice.tileId)}
							onclick={() => void retry(notice.tileId)}>Retry</Button
						>
					{/if}
					<Button variant="line" size="sm" onclick={() => remove(notice.tileId)}>Remove</Button>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="space-y-xs">
		<h2 class="text-card-name">{itemsHeading(rows.length)}</h2>
		<p class="text-body text-ink-faded">
			All go to <span class="font-semibold text-ink">{path ?? 'the shelf'}</span>. Tap a card to
			edit it, × to leave it out.
		</p>
	</div>

	{#if rows.length > 0}
		<ul class="space-y-sm" aria-label="Cards">
			{#each rows as row (row.id)}
				<ShelfCardRow
					{row}
					adding={shelfSubmit.currentId === row.id}
					retryingPhotos={shelfSubmit.retrying.includes(row.id)}
					onname={(name) => setName(row.id, name)}
					onretryphotos={() => void retryPhotos(row.id)}
				/>
			{/each}
		</ul>
	{/if}

	<ShelfSubmitBar />
</div>
