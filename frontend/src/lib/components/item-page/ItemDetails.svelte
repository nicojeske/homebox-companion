<script lang="ts">
	import { Pencil, Plus } from 'lucide-svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { device } from '$lib/stores/device.svelte';
	import { detailRows, type ItemRow } from '$lib/utils/itemRows';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { ItemDetail } from '$lib/types';
	import FillFromPhotosLink from './FillFromPhotosLink.svelte';
	import FillPill from './FillPill.svelte';
	import ItemTagChips from './ItemTagChips.svelte';
	import RowEditor from './RowEditor.svelte';

	/**
	 * The item's Details (spec #40, Item page > Details; DESIGN.md, Cabinet panes): the Tags as
	 * chips first, then every filled field as a ruled line that edits in place, then the empty
	 * fields folded into "+ Field" chips that open the same input. One row is open at a time
	 * (the workflow's `openRow`); a save is the workflow's `saveRow`. From 1024px the lines sit
	 * in two columns, with multi-line fields across both.
	 */
	interface Props {
		item: ItemDetail;
	}

	let { item }: Props = $props();

	const rows = $derived(detailRows(item, itemDetailWorkflow.knownFieldNames));
	const openKey = $derived(itemDetailWorkflow.openRowKey);
	const shown = $derived(rows.filter((row) => row.filled || row.key === openKey));
	const folded = $derived(rows.filter((row) => !row.filled && row.key !== openKey));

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
		class="grid grid-cols-1 rounded-card border border-card-edge bg-card-stock px-lg pb-sm lg:grid-cols-2 lg:gap-x-section"
	>
		<div class="lg:col-span-2">
			<FillFromPhotosLink {item} />
		</div>

		<div class="lg:col-span-2">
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
					? 'lg:col-span-2'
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
					<button
						type="button"
						class="group flex min-h-touch w-full min-w-0 items-center justify-between gap-sm rounded-tag py-sm text-left {FOCUS_RING}"
						onclick={() => itemDetailWorkflow.openRow(row.key)}
						aria-label="Edit {row.label}: {row.value}"
					>
						<span
							class="min-w-0 break-words font-record text-typed-entry text-ink {wide(row)
								? 'whitespace-pre-wrap'
								: ''}">{row.value}</span
						>
						<Pencil
							size={14}
							class="shrink-0 text-ink-pencil transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 {device.isMouse
								? 'opacity-0'
								: 'opacity-60'}"
						/>
					</button>
				{/if}
			</div>
		{/each}

		{#if folded.length > 0}
			<ul class="flex flex-wrap gap-sm py-md lg:col-span-2" aria-label="Empty fields">
				{#each folded as row (row.key)}
					<li class="flex max-w-full flex-wrap items-center gap-xs">
						<button
							type="button"
							class="relative inline-flex min-h-9 items-center gap-xs rounded-control border border-dashed border-ink-pencil px-md text-label font-semibold text-ink-faded transition-colors hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
							onclick={() => itemDetailWorkflow.openRow(row.key)}
							aria-label="Add {row.label}"
						>
							<Plus size={14} />
							{row.label}
						</button>
						{#if itemDetailWorkflow.fillRows[row.key] !== undefined}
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
