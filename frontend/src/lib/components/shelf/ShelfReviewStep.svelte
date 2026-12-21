<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { ChevronRight, ImagePlus } from 'lucide-svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { cardRows, itemsHeading, tileNotices } from '$lib/shelf/review';
	import { leaveOut, leftOutRows, putBack } from '$lib/shelf/leftOut';
	import { goToStep } from '$lib/shelf/navigate';
	import { removeTile } from '$lib/shelf/tiles';
	import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
	import { shelfAnalysis } from '$lib/workflows/shelfAnalysis.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import ShelfCardRow from './ShelfCardRow.svelte';
	import ShelfSubmitBar from './ShelfSubmitBar.svelte';
	import { shelfSubmit } from '$lib/workflows/shelfSubmit.svelte';
	import { openDone } from '$lib/shelf/navigate';
	import TilePhoto from './TilePhoto.svelte';

	/**
	 * Review (spec #46): the card list, with a notice on top for each tile that failed (Retry,
	 * Remove) or found nothing (Remove). The rest of Review is usable beside a failed tile.
	 * Later tickets add to it: Left out and Put back (#172), the card form (#173), Submit all and
	 * Print n (#171, #179), duplicates (#177, #178): they pass `onopen` / `onleaveout` to the
	 * rows and add their parts to the list.
	 */
	const record = $derived(shelfSession.record);
	const rows = $derived(record ? cardRows(record, (id) => locationStore.pathOf(id) ?? null) : []);
	const leftOutList = $derived(record ? leftOutRows(record) : []);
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

	/** × on a card: it goes to Left out as "removed", with an Undo toast. */
	function leaveCardOut(cardId: string): void {
		let left = false;
		shelfSession.update((r) => {
			left = leaveOut(r, cardId);
		});
		if (!left) return;
		showToast('Left out.', 'success', UNDO_TOAST_MS, {
			action: { label: 'Undo', run: () => put(cardId) },
		});
	}

	function put(cardId: string): void {
		shelfSession.update((r) => void putBack(r, cardId));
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
		<div class="flex items-center justify-between gap-md">
			<h2 class="text-card-name">{itemsHeading(rows.length)}</h2>
			<Button variant="line" size="sm" onclick={() => void goToStep('capture')}>
				<ImagePlus size={16} aria-hidden="true" /> More photos
			</Button>
		</div>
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
					onleaveout={() => leaveCardOut(row.id)}
					onname={(name) => setName(row.id, name)}
					onretryphotos={() => void retryPhotos(row.id)}
				/>
			{/each}
		</ul>
	{/if}

	{#if leftOutList.length > 0}
		<details class="group rounded-card border border-card-edge bg-card-stock">
			<summary
				class="flex cursor-pointer list-none items-center gap-sm p-sm text-label {FOCUS_RING} {TOUCH_HIT_AREA}"
			>
				<ChevronRight
					size={16}
					class="shrink-0 text-ink-pencil transition-transform group-open:rotate-90"
					aria-hidden="true"
				/>
				Left out · {leftOutList.length}
			</summary>
			<ul class="divide-y divide-ruled-line border-t border-ruled-line" aria-label="Left out">
				{#each leftOutList as entry (entry.id)}
					<li class="flex items-center gap-md p-sm">
						<span class="size-10 shrink-0 overflow-hidden rounded-tag bg-oak-raised">
							{#if entry.photoId}
								{@const photoId = entry.photoId}
								{#key photoId}
									<TilePhoto load={() => shelfSession.photoBlob(photoId)} />
								{/key}
							{/if}
						</span>
						<span class="min-w-0 flex-1">
							<span
								class="block truncate text-body {entry.name
									? 'font-semibold text-ink'
									: 'italic text-ink-faded'}">{entry.name ?? 'No name yet'}</span
							>
							<span class="block text-caption text-ink-faded">{entry.reason}</span>
						</span>
						<Button variant="line" size="sm" onclick={() => put(entry.id)}>Put back</Button>
					</li>
				{/each}
			</ul>
		</details>
	{/if}

	<ShelfSubmitBar />
</div>
