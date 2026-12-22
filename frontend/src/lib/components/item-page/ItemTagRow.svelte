<script lang="ts">
	import { Check, Printer, QrCode } from 'lucide-svelte';
	import EditPencil from './EditPencil.svelte';
	import Button from '$lib/components/Button.svelte';
	import { AssetIdInput } from '$lib/components/form';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { isAutoCallNumber } from '$lib/components/callNumber';
	import { device } from '$lib/stores/device.svelte';
	import PrinterReason from '$lib/components/PrinterReason.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { ItemDetail } from '$lib/types';

	/**
	 * The item's asset ID and its tag (today's asset ID / Print tag / Reprint tag area, moved
	 * from the retired edit form and the page foot). The asset ID edits as an inline row (`assetId`
	 * in the workflow's one-open-row rule); while open, `AssetIdInput` holds the scans as a task
	 * and blocks a refused number with Open that item / Move tag here.
	 */
	interface Props {
		item: ItemDetail;
		/**
		 * An untagged item whose Not tagged problem is dismissed (so the Needs a look strip has no
		 * Print button) still prints its tag from here.
		 */
		printWhenUntagged?: boolean;
	}

	let { item, printWhenUntagged = false }: Props = $props();

	const editing = $derived(itemDetailWorkflow.openRowKey === 'assetId');
	let draft = $state<string | null>(null);
	let refused = $state(false);
	/** "or scan a spare": the edit opens with the camera already reading into it. */
	let scanOnOpen = $state(false);

	function open(withCamera = false): void {
		scanOnOpen = withCamera && device.isTouch;
		draft = item.assetId;
		itemDetailWorkflow.openRow('assetId');
	}

	function save(): void {
		if (!refused) void itemDetailWorkflow.saveRow('assetId', draft ?? '');
	}
</script>

<section aria-label="Asset tag" class="rounded-card border border-card-edge bg-card-stock px-md">
	{#if editing}
		<div class="flex flex-col gap-sm py-md">
			<AssetIdInput
				value={draft}
				onChange={(value) => (draft = value)}
				excludeItemId={item.id}
				onRefusalChange={(blocked) => (refused = blocked)}
				onMoved={() => void itemDetailWorkflow.assetIdMoved()}
				scanTaskLabel="Editing"
				scanTaskTarget="field"
				focusOnOpen
				{scanOnOpen}
				onScanned={(assetId) => void itemDetailWorkflow.saveRow('assetId', assetId)}
			/>
			{#if itemDetailWorkflow.rowError}
				<p role="alert" class="text-label text-late-red">{itemDetailWorkflow.rowError}</p>
			{/if}
			<div class="flex justify-end gap-sm">
				<Button
					variant="text"
					size="sm"
					onclick={() => itemDetailWorkflow.closeRow()}
					disabled={itemDetailWorkflow.rowSaving}
				>
					Cancel
				</Button>
				<Button
					variant="primary"
					size="sm"
					onclick={save}
					disabled={refused}
					loading={itemDetailWorkflow.rowSaving}
				>
					<Check size={16} strokeWidth={2.5} />
					Save
				</Button>
			</div>
		</div>
	{:else}
		<div class="grid min-h-touch grid-cols-[110px_1fr_auto] items-center gap-sm">
			<span class="text-label text-ink-faded">Asset ID</span>
			<button
				type="button"
				class="group flex min-h-touch items-center gap-sm rounded-tag text-left {FOCUS_RING}"
				onclick={() => open()}
				aria-label={item.assetId ? `Edit asset ID ${item.assetId}` : 'Add an asset ID'}
			>
				{#if item.assetId}
					<span
						class="font-record text-call-number-lg {isAutoCallNumber(item.assetId)
							? 'font-normal text-ink-pencil'
							: 'text-ink'}">{item.assetId}</span
					>
				{:else}
					<span class="text-label text-ink-pencil">Not tagged</span>
				{/if}
				<EditPencil />
			</button>
			{#if printerSettings.printingAvailable && itemDetailWorkflow.isTagged}
				<Button
					variant="text"
					size="sm"
					onclick={() => void itemDetailWorkflow.printTag()}
					disabled={printerSettings.printDisabledReason !== null}
					loading={itemDetailWorkflow.isPrinting}
				>
					<Printer size={16} />
					Reprint tag
				</Button>
			{:else if printerSettings.printingAvailable && printWhenUntagged && !itemDetailWorkflow.isTagged}
				<Button
					variant="text"
					size="sm"
					onclick={() => void itemDetailWorkflow.printTag()}
					disabled={printerSettings.printDisabledReason !== null}
					loading={itemDetailWorkflow.isPrinting}
				>
					<Printer size={16} />
					Print tag
				</Button>
			{:else}
				<span></span>
			{/if}
		</div>
		{#if !itemDetailWorkflow.isTagged && device.isTouch}
			<div class="pb-sm">
				<Button variant="text" size="sm" onclick={() => open(true)}>
					<QrCode size={16} />
					or scan a spare
				</Button>
			</div>
		{/if}
		{#if printerSettings.printingAvailable && (itemDetailWorkflow.isTagged || printWhenUntagged) && printerSettings.printDisabledReason}
			<PrinterReason class="pb-sm" />
		{/if}
	{/if}
</section>
