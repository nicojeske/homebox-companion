<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ChevronRight, ImagePlus } from 'lucide-svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { shelfScan } from '$lib/scan/shelfScan.svelte';
	import { markedCardId, tagCardId } from '$lib/shelf/cardMark';
	import { ShelfCardPager } from '$lib/workflows/shelfCardPager.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { cardRows, itemsHeading, openTileRows } from '$lib/shelf/review';
	import { duplicateCards, existingOf, lookalikeOf } from '$lib/shelf/duplicates';
	import { leftOutRows } from '$lib/shelf/leftOut';
	import { goToStep } from '$lib/shelf/navigate';
	import { shelfDuplicates } from '$lib/workflows/shelfDuplicates.svelte';
	import { shelfReview } from '$lib/workflows/shelfReview.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import ShelfCardRow from './ShelfCardRow.svelte';
	import ShelfOpenTiles from './ShelfOpenTiles.svelte';
	import ShelfSubmitBar from './ShelfSubmitBar.svelte';
	import { shelfSubmit } from '$lib/workflows/shelfSubmit.svelte';
	import { openDone } from '$lib/shelf/navigate';
	import ShelfCardSheet from './ShelfCardSheet.svelte';
	import ShelfThisIsItSheet from './ShelfThisIsItSheet.svelte';
	import DuplicateSheet from '$lib/components/quick-add/DuplicateSheet.svelte';
	import { shelfThisIsIt } from '$lib/workflows/shelfThisIsIt.svelte';
	import ShelfScanNotice from './ShelfScanNotice.svelte';
	import TilePhoto from './TilePhoto.svelte';

	/**
	 * Review (spec #46): the card list, with a row on top for each tile that gave no items
	 * (`ShelfOpenTiles`). The rest of Review is usable beside them.
	 * Left out and Put back, the card form, duplicates, Submit all and Print n hang off the rows
	 * and the sticky bar.
	 */
	const record = $derived(shelfSession.record);
	const rows = $derived(record ? cardRows(record, (id) => locationStore.pathOf(id) ?? null) : []);
	const leftOutList = $derived(record ? leftOutRows(record) : []);
	const openTiles = $derived(record ? openTileRows(record) : []);
	const path = $derived(
		shelfSession.location ? (locationStore.pathOf(shelfSession.location) ?? null) : null
	);

	/** The card whose form is open (a full-screen sheet over the list): scans go to it. */
	const cards = new ShelfCardPager({ leaveOut: (id) => shelfReview.leaveCardOut(id) });
	const markedId = $derived(record ? markedCardId(record) : null);
	/** After a scanned tag the mark stays for the barcode; the next tag goes further. */
	const markNote = $derived.by(() => {
		const next = record ? tagCardId(record) : null;
		if (next === markedId) return 'Next scan goes here';
		const at = record?.cards.findIndex((c) => c.id === next) ?? -1;
		return `Barcode goes here · next tag: card ${at + 1}`;
	});

	const review = shelfReview.scan;
	const notice = $derived(review.notice);
	const noticePlace = $derived.by(() => {
		const at = record?.cards.findIndex((c) => c.id === notice?.targetId) ?? -1;
		return at < 0 ? null : `Card ${at + 1}`;
	});

	onMount(() => {
		const unregisterScan = shelfScan.set('review', (code) =>
			(cards.session ?? review).onCode(code)
		);
		return () => {
			unregisterScan();
			review.clearNotice();
		};
	});

	async function openHolder(id: string, isLocation: boolean): Promise<void> {
		if (isLocation) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			await goto(resolveNavHref(`/locations/${encodeURIComponent(id)}`));
		} else {
			await goto(resolve('/items/[id]', { id }));
		}
	}

	/** The duplicate check: when cards appear and when a name, serial or barcode changes. */
	$effect(() => {
		if (record) shelfDuplicates.watch(duplicateCards(record));
	});

	/** The "+n more" list of a card's existing candidates. */
	const moreCandidates = $derived(
		shelfReview.moreFor && record
			? (existingOf(record, shelfDuplicates.results, shelfReview.moreFor)?.all ?? [])
			: []
	);

	async function retryPhotos(cardId: string): Promise<void> {
		if (await shelfReview.retryPhotos(cardId)) await openDone();
	}
</script>

<div class="space-y-lg font-interface text-ink">
	<ShelfOpenTiles rows={openTiles} />

	<div class="space-y-xs">
		<div class="flex items-center justify-between gap-md">
			<h2 class="text-card-name">{itemsHeading(rows.length)}</h2>
			<Button variant="line" size="sm" onclick={() => void goToStep('capture')}>
				<ImagePlus size={16} aria-hidden="true" /> More photos
			</Button>
		</div>
		<p class="text-body text-ink-faded">
			{rows.length > 0 ? 'All go' : 'Items go'} to
			<span class="font-semibold text-ink">{path ?? 'the shelf'}</span>.
			{#if rows.length > 0}
				Tap a card to edit it, × to leave it out.
			{/if}
		</p>
	</div>

	{#if notice}
		<ShelfScanNotice
			{notice}
			place={noticePlace}
			onopen={(id, isLocation) => void openHolder(id, isLocation)}
			onmovetag={() => review.moveTagHere()}
			onmovehere={() => review.moveHere()}
			ondismiss={() => review.clearNotice()}
		/>
	{/if}

	{#if rows.length > 0}
		<ul class="space-y-sm" aria-label="Cards">
			{#each rows as row (row.id)}
				{@const lookalike = record ? lookalikeOf(record, shelfDuplicates.results, row.id) : null}
				{@const existing = record ? existingOf(record, shelfDuplicates.results, row.id) : null}
				<ShelfCardRow
					{row}
					{lookalike}
					{existing}
					onthisisit={() => existing && void shelfReview.thisIsIt(row.id, existing.candidate)}
					onanother={() => shelfReview.dismissExisting(row.id)}
					onmore={() => shelfReview.openExisting(row.id)}
					marked={row.id === markedId}
					{markNote}
					onmark={() => shelfReview.markCard(row.id)}
					adding={shelfSubmit.busy(row.id)}
					retryingPhotos={shelfSubmit.retrying.includes(row.id)}
					onopen={() => cards.open(row.id)}
					onleaveout={() => shelfReview.leaveCardOut(row.id)}
					onname={(name) => shelfReview.setName(row.id, name)}
					onretryphotos={() => void retryPhotos(row.id)}
					onsame={() => lookalike && shelfReview.sameThing(row.id, lookalike.cardId)}
					ontwo={() => lookalike && shelfReview.keepSeparate(row.id, lookalike.cardId)}
				/>
			{/each}
		</ul>
	{/if}

	{#if leftOutList.length > 0}
		<details
			class="group rounded-card border border-card-edge bg-card-stock"
			open={leftOutList.some((e) => e.error || e.photoIssue) || undefined}
		>
			<summary
				class="flex min-h-touch cursor-pointer list-none items-center gap-sm p-sm text-label {FOCUS_RING}"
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
								class="line-clamp-2 break-words {entry.name
									? 'font-record text-typed-entry text-ink'
									: 'text-body italic text-ink-faded'}">{entry.name ?? 'No name yet'}</span
							>
							<span class="block text-caption text-ink-faded">
								{entry.updated ? 'updated' : entry.reason}
							</span>
							{#if entry.error}
								<span class="block text-caption text-late-red" role="alert"
									>Couldn't update: {entry.error}</span
								>
							{/if}
							{#if entry.photoIssue}
								<span class="flex items-center gap-sm text-caption text-late-red">
									{entry.photoIssue}
									<Button
										variant="text"
										size="sm"
										loading={shelfSubmit.retrying.includes(entry.id)}
										onclick={() => void retryPhotos(entry.id)}>Retry</Button
									>
								</span>
							{/if}
						</span>
						{#if !entry.updated}
							<Button variant="line" size="sm" onclick={() => shelfReview.putBack(entry.id)}
								>Put back</Button
							>
						{/if}
					</li>
				{/each}
			</ul>
		</details>
	{/if}

	<ShelfSubmitBar />
</div>

<ShelfThisIsItSheet flow={shelfThisIsIt} onapply={() => shelfReview.applyThisIsIt()} />

<DuplicateSheet
	open={shelfReview.moreFor !== null}
	candidates={moreCandidates}
	onanother={() => shelfReview.moreFor && shelfReview.dismissExisting(shelfReview.moreFor)}
	onjustopen={(c) => {
		shelfReview.closeExisting();
		void goto(resolve('/items/[id]', { id: c.id }));
	}}
	onclose={() => shelfReview.closeExisting()}
>
	{#snippet action(candidate)}
		<Button
			variant="primary"
			size="sm"
			onclick={() =>
				shelfReview.moreFor && void shelfReview.thisIsIt(shelfReview.moreFor, candidate)}
			>Update this item</Button
		>
	{/snippet}
</DuplicateSheet>

{#if cards.session}
	<ShelfCardSheet {cards} />
{/if}
