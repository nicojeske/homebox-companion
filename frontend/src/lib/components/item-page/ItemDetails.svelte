<script lang="ts">
	import { Plus } from 'lucide-svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { DASHED_CHIP, FOCUS_RING } from '$lib/components/partStyles';
	import { collectionStore } from '$lib/stores/collection.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { formatPrice } from '$lib/utils/itemState';
	import { detailRows, type ItemRow } from '$lib/utils/itemRows';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { ItemDetail } from '$lib/types';
	import EditPencil from './EditPencil.svelte';
	import FillPill from './FillPill.svelte';
	import ItemTagChips from './ItemTagChips.svelte';
	import ReplacePill from './ReplacePill.svelte';
	import RowEditor from './RowEditor.svelte';

	/**
	 * The item's Details (spec #40, Item page > Details; DESIGN.md, Cabinet panes): the Tags as
	 * chips first, then every filled field as a ruled line that edits in place, then the empty
	 * fields folded into "+ Field" chips that open the same input. One row is open at a time
	 * (the workflow's `openRow`); Photo fix replacements sit under their filled rows; a save is the workflow's `saveRow`. From 1024px the lines sit
	 * in two columns, with multi-line fields across both; `oneColumn` keeps one column at every
	 * width (the desktop detail pane, spec #41).
	 */
	interface Props {
		item: ItemDetail;
		oneColumn?: boolean;
	}

	let { item, oneColumn = false }: Props = $props();

	/** The two-column classes from 1024px, unless held to one column. */
	const twoCols = $derived(oneColumn ? '' : 'lg:grid-cols-2 lg:gap-x-section');
	const span = $derived(oneColumn ? '' : 'lg:col-span-2');

	const rows = $derived(detailRows(item, itemDetailWorkflow.knownFieldNames));
	const openKey = $derived(itemDetailWorkflow.openRowKey);
	const shown = $derived(rows.filter((row) => row.filled || row.key === openKey));
	const folded = $derived(rows.filter((row) => !row.filled && row.key !== openKey));

	/** A row's value as the line reads: the price in the collection's currency, like the status card. */
	function shownValue(row: ItemRow): string {
		if (row.kind !== 'price') return row.value;
		return formatPrice(
			Number(row.value),
			collectionStore.selectedGroup?.currency ?? null,
			undefined
		);
	}

	/** Multi-line fields, and the open row (room for its input and error), span both columns. */
	function wide(row: ItemRow): boolean {
		return row.kind === 'multiline' || row.key === openKey;
	}
</script>

<section aria-label="Details">
	<SectionTab label="Details" flush>
		{#snippet actions()}
			<span class="text-caption text-ink-pencil">
				{device.isMouse ? 'Click' : 'Tap'} a line to edit
			</span>
		{/snippet}
	</SectionTab>

	<div
		class="grid grid-cols-1 rounded-card border border-card-edge bg-card-stock px-lg pb-sm {twoCols}"
	>
		<div class={span}>
			<ItemTagChips
				tags={item.tags}
				suggestions={itemDetailWorkflow.fillTags}
				ondismiss={(name) => itemDetailWorkflow.dismissFillTag(name)}
			/>
		</div>

		{#each shown as row (row.key)}
			<div
				class="grid min-h-touch grid-cols-[120px_minmax(0,1fr)] items-start border-b border-ruled-line {wide(
					row
				)
					? span
					: ''}"
			>
				<span class="self-start pt-gutter text-label text-ink-faded">{row.label}</span>
				{#if row.key === openKey}
					<RowEditor
						{row}
						error={itemDetailWorkflow.rowError}
						saving={itemDetailWorkflow.rowSaving}
						onsave={(value) => void itemDetailWorkflow.saveRow(row.key, value)}
						oncancel={() => itemDetailWorkflow.closeRow()}
					/>
				{:else}
					<div class="min-w-0">
						<button
							type="button"
							class="group flex min-h-touch w-full min-w-0 items-center justify-between gap-sm rounded-tag py-sm text-left {FOCUS_RING}"
							onclick={() => itemDetailWorkflow.openRow(row.key)}
							aria-label="Edit {row.label}: {shownValue(row)}"
						>
							<span
								class="min-w-0 break-words font-record text-typed-entry text-ink {wide(row)
									? 'whitespace-pre-wrap'
									: ''}">{shownValue(row)}</span
							>
							<EditPencil />
						</button>
						{#if !itemDetailWorkflow.fillInBlock && itemDetailWorkflow.fillReplacements[row.key] !== undefined}
							<div class="pb-sm">
								<ReplacePill
									label={row.label}
									oldValue={row.value}
									value={itemDetailWorkflow.fillReplacements[row.key]}
									busy={itemDetailWorkflow.rowSaving}
									onuse={() => void itemDetailWorkflow.useReplacement(row.key)}
									ondismiss={() => itemDetailWorkflow.dismissReplacement(row.key)}
								/>
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/each}

		{#if folded.length > 0}
			<ul class="flex flex-wrap gap-sm py-md {span}" aria-label="Empty fields">
				{#each folded as row (row.key)}
					<li class="flex max-w-full flex-wrap items-center gap-xs">
						<button
							type="button"
							class={DASHED_CHIP}
							onclick={() => itemDetailWorkflow.openRow(row.key)}
							aria-label="Add {row.label}"
						>
							<Plus size={14} />
							{row.label}
						</button>
						{#if !itemDetailWorkflow.fillInBlock && itemDetailWorkflow.fillRows[row.key] !== undefined}
							<FillPill
								label={row.label}
								value={itemDetailWorkflow.fillRows[row.key]}
								busy={itemDetailWorkflow.rowSaving}
								onuse={() => void itemDetailWorkflow.useFill(row.key)}
								ondismiss={() => itemDetailWorkflow.dismissFill(row.key)}
							/>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</section>
