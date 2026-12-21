<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ChevronRight, ImagePlus } from 'lucide-svelte';
	import { entities } from '$lib/api/entities';
	import { barcode as barcodeApi } from '$lib/api/barcode';
	import { resolveNavHref } from '$lib/navigation/config';
	import { shelfScan } from '$lib/scan/shelfScan.svelte';
	import { markCard, markedCardId } from '$lib/shelf/cardMark';
	import { ReviewScan } from '$lib/shelf/reviewScan.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import type { CardFormSession } from '$lib/workflows/shelfCardForm.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { cardRows, itemsHeading, tileNotices } from '$lib/shelf/review';
	import {
		anotherOne,
		duplicateCards,
		existingOf,
		lookalikeOf,
		sameThing,
		twoOfThem,
	} from '$lib/shelf/duplicates';
	import { leaveOut, leftOutRows, putBack } from '$lib/shelf/leftOut';
	import { goToStep } from '$lib/shelf/navigate';
	import { removeTile } from '$lib/shelf/tiles';
	import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
	import { shelfAnalysis } from '$lib/workflows/shelfAnalysis.svelte';
	import { shelfDuplicates } from '$lib/workflows/shelfDuplicates.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import ShelfCardRow from './ShelfCardRow.svelte';
	import ShelfSubmitBar from './ShelfSubmitBar.svelte';
	import { shelfSubmit } from '$lib/workflows/shelfSubmit.svelte';
	import { openDone } from '$lib/shelf/navigate';
	import ShelfCardSheet from './ShelfCardSheet.svelte';
	import ShelfThisIsItSheet from './ShelfThisIsItSheet.svelte';
	import DuplicateSheet from '$lib/components/quick-add/DuplicateSheet.svelte';
	import { shelfThisIsIt } from '$lib/workflows/shelfThisIsIt.svelte';
	import type { DuplicateCandidate } from '$lib/api/items';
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

	/** The card whose form is open (a full-screen sheet over the list). */
	let openCard = $state<string | null>(null);

	/** The open card form's session: while it is open, scans go to that card. */
	let formSession: CardFormSession | null = null;
	const markedId = $derived(record ? markedCardId(record) : null);

	const review = new ReviewScan({
		lookups: {
			get: (id) => entities.get(id),
			holdersOf: (id) => entities.holdersOf(id),
			nextTag: async () => {
				await printerSettings.ensureLoaded();
				return printerSettings.state?.next_tag_number ?? null;
			},
		},
		record: () => shelfSession.record,
		update: (change) => shelfSession.update(change),
		pathOf: (id) => locationStore.pathOf(id),
		lookup: (gtin) => barcodeApi.lookup(gtin),
		notify: (message, undo) =>
			showToast(
				message,
				'success',
				UNDO_TOAST_MS,
				undo ? { action: { label: 'Undo', run: undo } } : {}
			),
		warn: (message) => showToast(message, 'warning'),
	});
	const notice = $derived(review.notice);

	onMount(() =>
		shelfScan.set('review', (code) =>
			formSession ? formSession.scan.onCode(code) : review.onCode(code)
		)
	);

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

	/** Same thing: leaves this card out as "same as card n"; Undo is Put back. */
	function same(cardId: string, earlierId: string): void {
		let done = false;
		shelfSession.update((r) => {
			done = sameThing(r, cardId, earlierId);
		});
		if (!done) return;
		showToast('Left out as the same thing.', 'success', UNDO_TOAST_MS, {
			action: { label: 'Undo', run: () => put(cardId) },
		});
	}

	/** The "+n more" list of a card's existing candidates. */
	let moreFor = $state<string | null>(null);
	const moreCandidates = $derived(
		moreFor && record ? (existingOf(record, shelfDuplicates.results, moreFor)?.all ?? []) : []
	);

	async function thisIsIt(cardId: string, candidate: DuplicateCandidate): Promise<void> {
		moreFor = null;
		await shelfThisIsIt.begin(cardId, candidate);
	}

	/** Apply on Submit all: the card goes to Left out; Undo is Put back. */
	function applyThisIsIt(): void {
		const cardId = shelfThisIsIt.cardId;
		if (!cardId || !shelfThisIsIt.apply()) return;
		showToast('Left out: it will update the item you already have.', 'success', UNDO_TOAST_MS, {
			action: { label: 'Undo', run: () => put(cardId) },
		});
	}

	/** It's another one: the warning clears for these items; nothing else is stored. */
	function another(cardId: string): void {
		moreFor = null;
		shelfSession.update((r) => {
			const found = existingOf(r, shelfDuplicates.results, cardId);
			if (found)
				anotherOne(
					r,
					cardId,
					found.all.map((c) => c.id)
				);
		});
	}

	function two(cardId: string, earlierId: string): void {
		shelfSession.update((r) => twoOfThem(r, cardId, earlierId));
	}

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
		{@const marked = rows.find((r) => r.id === markedId)}
		{#if marked}
			<p class="text-caption text-brass-ink">Next scan goes to card {marked.position}</p>
		{/if}
	{/if}

	{#if notice}
		<div class="rounded-card border border-late-red p-gutter text-label text-late-red" role="alert">
			{#if notice.kind === 'held'}
				Already on <span class="font-semibold">{notice.holder.name}</span>
				<span class="mt-xs flex flex-wrap gap-sm">
					<Button
						variant="line"
						size="sm"
						onclick={() => void openHolder(notice.holder.id, notice.holder.isLocation)}
					>
						{notice.holder.isLocation ? 'Open that location' : 'Open that item'}
					</Button>
					<Button variant="line" size="sm" onclick={() => review.moveTagHere()}>
						Move tag here
					</Button>
				</span>
			{:else if notice.kind === 'heldInSession'}
				Already on card {notice.position}
				<span class="mt-xs flex flex-wrap gap-sm">
					<Button variant="line" size="sm" onclick={() => review.moveHere()}>Move here</Button>
				</span>
			{:else}
				{notice.message}
			{/if}
		</div>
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
					onthisisit={() => existing && void thisIsIt(row.id, existing.candidate)}
					onanother={() => another(row.id)}
					onmore={() => (moreFor = row.id)}
					marked={row.id === markedId}
					onmark={() => shelfSession.update((r) => void markCard(r, row.id))}
					adding={shelfSubmit.currentId === row.id}
					retryingPhotos={shelfSubmit.retrying.includes(row.id)}
					onopen={() => (openCard = row.id)}
					onleaveout={() => leaveCardOut(row.id)}
					onname={(name) => setName(row.id, name)}
					onretryphotos={() => void retryPhotos(row.id)}
					onsame={() => lookalike && same(row.id, lookalike.cardId)}
					ontwo={() => lookalike && two(row.id, lookalike.cardId)}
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
							<Button variant="line" size="sm" onclick={() => put(entry.id)}>Put back</Button>
						{/if}
					</li>
				{/each}
			</ul>
		</details>
	{/if}

	<ShelfSubmitBar />
</div>

<ShelfThisIsItSheet flow={shelfThisIsIt} onapply={applyThisIsIt} />

<DuplicateSheet
	open={moreFor !== null}
	candidates={moreCandidates}
	onanother={() => moreFor && another(moreFor)}
	onjustopen={(c) => void goto(resolve('/items/[id]', { id: c.id }))}
	onclose={() => (moreFor = null)}
>
	{#snippet action(candidate)}
		<Button variant="line" size="sm" onclick={() => moreFor && void thisIsIt(moreFor, candidate)}
			>This is it</Button
		>
	{/snippet}
</DuplicateSheet>

{#if openCard}
	<ShelfCardSheet
		cardId={openCard}
		onclose={() => (openCard = null)}
		onsession={(s) => (formSession = s)}
	/>
{/if}
