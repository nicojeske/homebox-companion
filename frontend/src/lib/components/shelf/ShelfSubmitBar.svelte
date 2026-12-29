<script lang="ts">
	import { onMount } from 'svelte';
	import { Printer } from 'lucide-svelte';
	import BottomBar from '$lib/components/BottomBar.svelte';
	import CeilingWarning from '$lib/components/CeilingWarning.svelte';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { printTargets, untaggedCards } from '$lib/shelf/printN';
	import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
	import { showToast } from '$lib/stores/ui.svelte';
	import { formatAssetId } from '$lib/utils/assetId';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { shelfPrintN } from '$lib/workflows/shelfPrintN.svelte';
	import { describeTags, tagPrint } from '$lib/workflows/tagPrint.svelte';
	import ShelfPrintRun from './ShelfPrintRun.svelte';
	import { openDone } from '$lib/shelf/navigate';
	import { blockerLine, submitState } from '$lib/shelf/submit';
	import { shelfDuplicates } from '$lib/workflows/shelfDuplicates.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import { shelfSubmit } from '$lib/workflows/shelfSubmit.svelte';

	/**
	 * Review's bottom bar (spec #46, #171): Submit all n with progress ("Adding 4 of 12…"), the
	 * blockers line above it ("2 need a look before Submit all (No name, Tile without items)"),
	 * "k failed · Retry failed" after a run that had failures, and Done when every item exists
	 * or the failed cards were left out; a card with photos owed keeps its own Retry and holds Done back. Print n (#179)
	 * sits beside it: it numbers the untagged cards in list order; the numbers show on the cards.
	 */
	const state = $derived(
		shelfSession.record ? submitState(shelfSession.record, shelfDuplicates.results) : null
	);
	const line = $derived(state ? blockerLine(state) : null);
	const failed = $derived((state?.failed.length ?? 0) + (state?.haveFailed.length ?? 0));
	const total = $derived((state?.waiting.length ?? 0) + (state?.haveWaiting.length ?? 0));
	/** Every item exists (some photos may be owed, or the failed cards were left out). */
	const allAdded = $derived(!!state?.allAdded);
	/** Done opens: nothing is owed, not even a photo (a card with photos owed has its own Retry). */
	const finished = $derived(!!state?.finished);
	const owing = $derived((state?.photoIssues.length ?? 0) + (state?.havePhotoIssues.length ?? 0));

	const untagged = $derived(shelfSession.record ? untaggedCards(shelfSession.record).length : 0);
	/** With cards added, "All tagged" would sit above rows that say "no tag". */
	const showPrint = $derived(
		!!state &&
			state.included.length > 0 &&
			(untagged > 0 || !state.included.some((c) => c.submit?.item))
	);

	/** The tile or card the "need a look" line went to last: the next tap goes on from it. */
	let lookedAt: string | null = null;

	/** Scroll to the next blocker in list order (tiles first, as on screen) and ring it. */
	function lookNext(): void {
		if (!state) return;
		const ids = [...state.openTiles, ...state.blocked].map((b) => b.id);
		lookedAt = ids[(ids.indexOf(lookedAt ?? '') + 1) % ids.length] ?? null;
		for (const row of document.querySelectorAll('[data-flagged]'))
			row.removeAttribute('data-flagged');
		const row = document.querySelector(`[data-look="${lookedAt}"]`);
		row?.setAttribute('data-flagged', '');
		row?.scrollIntoView({ block: 'center' });
	}
	onMount(() => void printerSettings.ensureLoaded());

	/** Call straight from the click (the printer picker needs the gesture). */
	function printN(): void {
		// Read when it prints: it may wait for the printer settings while cards get tags.
		const targets = () => (shelfSession.record ? printTargets(shelfSession.record) : []);
		const settled = () => {
			const run = shelfPrintN.run;
			const sent = run?.entries?.filter((e) => e.row < run.printed) ?? [];
			const spare = sent.find((e) => e.spare);
			if (run?.pairs && sent.length > 0) {
				showToast(
					`Printed ${describeTags(run.pairs.slice(0, run.printed))} in list order` +
						(spare ? ` · ${formatAssetId(spare.number)} is a spare` : ''),
					'success',
					UNDO_TOAST_MS,
					{ action: tagPrint.reprintLastAction() }
				);
			}
			shelfPrintN.close();
		};
		void shelfPrintN.start(async () => targets(), settled, targets().length);
	}

	async function go(): Promise<void> {
		if (finished) return void (await openDone());
		if (allAdded) return;
		if ((await shelfSubmit.run()) === 'done') await openDone();
	}
</script>

{#if state && (state.included.length > 0 || state.haveWaiting.length > 0 || state.needLook > 0 || state.allAdded)}
	<BottomBar class="space-y-xs font-interface">
		{#if shelfDuplicates.failed && !shelfSubmit.running}
			<p class="flex items-center justify-center gap-sm text-caption text-ink-faded" role="status">
				Couldn't check for duplicates ·
				<button
					type="button"
					class="rounded-tag text-brass-ink underline {FOCUS_RING} {TOUCH_HIT_AREA}"
					onclick={() => shelfDuplicates.retry()}>Retry</button
				>
			</p>
		{/if}
		{#if line}
			<p class="text-center text-caption text-late-red" role="status">
				<button
					type="button"
					class="min-h-touch rounded-tag underline {FOCUS_RING}"
					onclick={lookNext}>{line}</button
				>
			</p>
		{:else if failed > 0 && !shelfSubmit.running}
			<p class="text-center text-caption text-late-red" role="status">{failed} failed</p>
		{/if}
		{#if owing > 0 && !shelfSubmit.running}
			<p class="text-center text-caption text-late-red" role="status">
				{owing === 1 ? '1 card has' : `${owing} cards have`} photos to retry before Done
			</p>
		{/if}
		<CeilingWarning class="justify-center" />
		<ShelfPrintRun service={shelfPrintN} />
		<div class="flex gap-sm">
			{#if showPrint}
				<Button
					variant="line"
					disabled={shelfSubmit.running || shelfPrintN.printing || untagged === 0}
					loading={shelfPrintN.printing}
					onclick={printN}
				>
					<Printer size={18} aria-hidden="true" />
					<span class="whitespace-nowrap"
						>{untagged === 0 ? 'All tagged' : `Print ${untagged}`}</span
					>
				</Button>
			{/if}
			<Button
				variant="primary"
				full
				loading={shelfSubmit.running}
				disabled={shelfSubmit.running ||
					shelfPrintN.printing ||
					(!allAdded && state.needLook > 0) ||
					(allAdded && !finished)}
				onclick={() => void go()}
			>
				{#if shelfSubmit.running && shelfSubmit.progress}
					Adding {shelfSubmit.progress.current} of {shelfSubmit.progress.total}…
				{:else if allAdded}
					Done
				{:else if failed > 0}
					Retry failed
				{:else}
					Submit all{total > 0 ? ` ${total}` : ''}
				{/if}
			</Button>
		</div>
	</BottomBar>
{/if}
