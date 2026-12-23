<script lang="ts">
	/**
	 * Print spare tags (`/print-tags`): choose a row count, see the range, print the batch with
	 * progress per row; Resume or Stop here after a failure; Reprint last. State lives in
	 * `printTags` (this screen) and `tagPrint` (the shared print pipeline); this is only the view.
	 */
	import { onMount } from 'svelte';
	import { Minus, Plus, TriangleAlert } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import NeedsLookNote from '$lib/components/NeedsLookNote.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import TagNumberText from '$lib/components/TagNumberText.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { formatAssetId } from '$lib/utils/assetId';
	import { applyRouteGuard } from '$lib/utils/routeGuard';
	import { PRINTING_NEEDS_CHROME, printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { MAX_ROWS, MIN_ROWS, printTags, type RowStatus } from '$lib/workflows/printTags.svelte';
	import { describeTags, tagPrint } from '$lib/workflows/tagPrint.svelte';

	onMount(async () => {
		await getInitPromise();
		if (!applyRouteGuard({ auth: true })) return;
		// Fresh every visit: another device may have moved the Next tag number.
		if (printerSettings.printingAvailable) await printerSettings.load();
	});

	const batch = $derived(printTags.batch);
	const rows = $derived(printTags.rows);
	const printedCount = $derived(rows.filter((r) => r.status === 'printed').length);
	const lastPrint = $derived(tagPrint.lastPrint);
	const disabledReason = $derived(printTags.disabledReason);

	/** How each row status reads: its words, their ink and the mark before them. */
	const STATUS: Record<RowStatus, { words: string; tone: string; mark: 'dot' | 'spin' | null }> = {
		waiting: { words: 'Waiting', tone: 'text-ink-pencil', mark: null },
		printing: { words: 'Printing…', tone: 'text-ink', mark: 'spin' },
		printed: { words: 'Printed', tone: 'text-ink', mark: 'dot' },
		failed: { words: "Didn't print", tone: 'text-late-red', mark: null },
		skipped: { words: 'Not printed (gap)', tone: 'text-ink-pencil', mark: null },
	};

	const STEPPER =
		'grid size-touch shrink-0 place-items-center rounded-control border border-card-edge bg-oak-raised text-ink transition-colors hover:border-ink-pencil disabled:cursor-not-allowed disabled:text-ink-pencil disabled:hover:border-card-edge';
</script>

<svelte:head>
	<title>Print spare tags - Homebox Companion</title>
</svelte:head>

<div class="animate-in mx-auto max-w-2xl pb-section font-interface text-ink">
	{#if !printerSettings.printingAvailable}
		<NeedsLookNote>
			<span class="flex items-start gap-sm">
				<TriangleAlert size={18} class="mt-hairline shrink-0 text-ink-faded" aria-hidden="true" />
				<span>{PRINTING_NEEDS_CHROME}</span>
			</span>
		</NeedsLookNote>
	{:else}
		<SectionTab label="New batch" flush />
		<IndexCard lift={false} title="Spare asset tags">
			{#snippet aside()}
				<span class="shrink-0 text-caption text-ink-pencil">{printTags.tagCount} tags</span>
			{/snippet}

			<div class="pt-xs">
				<label for="row-count" class="label">Rows to print, two tags each</label>
				<div class="flex items-center gap-sm">
					<button
						type="button"
						class="{STEPPER} {FOCUS_RING}"
						aria-label="One row fewer"
						disabled={printTags.printing || printTags.rowCount <= MIN_ROWS}
						onclick={() => printTags.setRowCount(printTags.rowCount - 1)}
					>
						<Minus size={18} aria-hidden="true" />
					</button>
					<input
						id="row-count"
						type="number"
						inputmode="numeric"
						min={MIN_ROWS}
						max={MAX_ROWS}
						value={printTags.rowCount}
						disabled={printTags.printing}
						onchange={(e) => {
							printTags.setRowCount(e.currentTarget.valueAsNumber);
							e.currentTarget.value = String(printTags.rowCount);
						}}
						class="input w-24 text-center font-interface"
					/>
					<button
						type="button"
						class="{STEPPER} {FOCUS_RING}"
						aria-label="One row more"
						disabled={printTags.printing || printTags.rowCount >= MAX_ROWS}
						onclick={() => printTags.setRowCount(printTags.rowCount + 1)}
					>
						<Plus size={18} aria-hidden="true" />
					</button>
					<span class="text-caption font-normal text-ink-pencil">{MIN_ROWS} to {MAX_ROWS}</span>
				</div>

				<!-- No range line once the batch does not fit: the disabled reason says why. -->
				{#if printTags.range || !printerSettings.state?.is_set}
					<p class="mt-md text-label text-ink-faded">
						{#if printTags.range}
							Prints <span class="font-record text-call-number text-ink"
								><TagNumberText text={printTags.range} /></span
							>
						{:else if printerSettings.state}
							No range yet: the Next tag number is not set.
						{:else if printerSettings.loadError}
							The Next tag number didn't load.
							<Button variant="text" size="sm" onclick={() => void printerSettings.load()}>
								Retry
							</Button>
						{:else}
							Loading the Next tag number…
						{/if}
					</p>
				{/if}

				<div class="mt-md">
					<Button
						full
						onclick={() => printTags.print()}
						disabled={disabledReason !== null || printTags.printing}
						loading={batch?.phase === 'printing' && batch.kind === 'new'}
					>
						Print {printTags.rowCount}
						{printTags.rowCount === 1 ? 'row' : 'rows'}
					</Button>
				</div>
				{#if disabledReason}
					<p class="mt-xs text-label text-ink-faded" role="note">{disabledReason}</p>
				{:else}
					<p class="mt-xs text-caption font-normal text-ink-pencil">
						The numbers are reserved when printing starts, so no other device gets them.
					</p>
				{/if}
			</div>
		</IndexCard>

		{#if batch}
			<SectionTab
				label={batch.kind === 'reprint' ? 'Reprint' : 'Batch'}
				guideWords={batch.pairs ? describeTags(batch.pairs) : undefined}
			/>
			<div class="rounded-card border border-card-edge bg-card-stock px-gutter py-sm">
				<p class="text-label text-ink-faded" aria-live="polite">
					{#if !batch.pairs}
						{batch.phase === 'printing' ? 'Reserving numbers…' : 'No numbers were reserved.'}
					{:else}
						<span class="font-bold text-ink">{printedCount} of {rows.length}</span>
						{rows.length === 1 ? 'row' : 'rows'} printed{#if batch.phase === 'done'}, done{:else if batch.phase === 'stopped'},
							the rest left as gaps{/if}
					{/if}
				</p>
				{#if rows.length > 0}
					<div
						class="mt-xs h-1 w-full overflow-hidden rounded-tag bg-tab-ledge"
						role="progressbar"
						aria-label="Rows printed"
						aria-valuemin={0}
						aria-valuemax={rows.length}
						aria-valuenow={printedCount}
					>
						<div
							class="h-full bg-brass-fill transition-[width]"
							style="width: {(printedCount / rows.length) * 100}%"
						></div>
					</div>
				{/if}

				{#if batch.phase === 'failed'}
					<div class="mt-sm border-t border-ruled-line pt-sm" role="alert">
						<p class="text-label text-late-red">{batch.error}</p>
						{#if printTags.canResume}
							<p class="mt-xs text-label text-ink-faded">
								Resume prints the rest with the same numbers. Stop here leaves them as gaps.
							</p>
							<div class="mt-sm flex flex-wrap items-center gap-sm">
								<Button variant="line" size="sm" onclick={() => printTags.resume()}>Resume</Button>
								<Button variant="text" size="sm" onclick={() => printTags.stopHere()}>
									Stop here
								</Button>
							</div>
						{/if}
					</div>
				{/if}
			</div>

			{#if rows.length > 0}
				<div class="mt-sm">
					<DrawerList ariaLabel="Rows">
						{#each rows as row, index (index)}
							{@const status = STATUS[row.status]}
							<li class="flex min-h-touch items-center gap-md py-xs">
								<span class="w-12 shrink-0 text-label text-ink-faded">Row {index + 1}</span>
								<span
									class="flex-1 whitespace-nowrap font-record text-typed-entry {row.status ===
									'skipped'
										? 'text-ink-pencil line-through'
										: 'text-ink'}"
								>
									{formatAssetId(row.pair[0])} · {formatAssetId(row.pair[1])}
								</span>
								<span class="flex shrink-0 items-center gap-xs text-label {status.tone}">
									{#if status.mark === 'dot'}
										<span class="size-2 rounded-round bg-ok-green" aria-hidden="true"></span>
									{:else if status.mark === 'spin'}
										<span
											class="size-3 animate-spin rounded-round border-2 border-card-edge border-t-ink-faded"
											aria-hidden="true"
										></span>
									{/if}
									{status.words}
								</span>
							</li>
						{/each}
					</DrawerList>
				</div>
			{/if}
		{/if}

		<SectionTab label="Reprint last" />
		<IndexCard lift={false}>
			{#if lastPrint}
				<p class="text-label text-ink-faded">
					The last print in this browser:
					<span class="font-record text-call-number text-ink"
						><TagNumberText text={describeTags(lastPrint)} /></span
					>
					({lastPrint.length}
					{lastPrint.length === 1 ? 'row' : 'rows'}). Prints them again without taking new numbers.
				</p>
				<div class="mt-sm">
					<Button
						variant="line"
						size="sm"
						onclick={() => printTags.reprintLast()}
						disabled={printTags.printing}
						loading={batch?.phase === 'printing' && batch.kind === 'reprint'}
					>
						Reprint last
					</Button>
				</div>
			{:else}
				<p class="text-label text-ink-faded">Nothing printed in this browser yet.</p>
			{/if}
		</IndexCard>
	{/if}
</div>
