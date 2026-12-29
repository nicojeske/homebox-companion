<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { FIELD_LABEL, FIELD_ROW } from '$lib/components/partStyles';
	import { Printer } from 'lucide-svelte';
	import CeilingWarning from '$lib/components/CeilingWarning.svelte';
	import { openHolder } from '$lib/scan/openHolder';
	import { device } from '$lib/stores/device.svelte';
	import PrinterReason from '$lib/components/PrinterReason.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { tagPrint, describeTags } from '$lib/workflows/tagPrint.svelte';
	import { FIELD_LABELS } from '$lib/workflows/quickAddForm.svelte';
	import type { FieldsSession } from './fieldsSession';
	import SourceChip from './SourceChip.svelte';

	/**
	 * The Asset tag line (spec #42, #118): a text field for a spare tag's number, read on Enter or
	 * leaving the field. On touch a scan arrives too (through the page's scan task), and "Remove
	 * tag" takes a set number off (#213 G4). Both go through `QuickAddAssetTag`: a spare tag fills the field, a held
	 * one raises the block (Open that item, Move tag here), a refused one says why and the field
	 * stays as it was.
	 */
	let { add }: { add: Pick<FieldsSession, 'form' | 'assetTag' | 'printTag' | 'writeWord'> } =
		$props();

	const form = $derived(add.form);
	const field = $derived(form.field('assetTag'));
	const notice = $derived(add.assetTag.notice);
	const moveFrom = $derived(form.moveFrom);

	const printTag = $derived(add.printTag);
	const canShowPrint = $derived(printerSettings.printingAvailable);
	const lastPrint = $derived(tagPrint.lastPrint);

	/** What is being typed (mouse) until it is read; null shows the form's value. */
	let typing = $state<string | null>(null);

	async function commit(): Promise<void> {
		const text = typing;
		if (text === null) return;
		await add.assetTag.typed(text);
		typing = null;
	}

	/** Remove tag: what is typed goes too, and a check still running is dropped. */
	function remove(): void {
		typing = null;
		void add.assetTag.typed('');
	}
</script>

<div class="{FIELD_ROW} py-xs">
	<label for="qa-assetTag" class={FIELD_LABEL}>{FIELD_LABELS.assetTag}</label>
	<div class="flex min-w-0 flex-col gap-xs">
		<div class="flex flex-col items-start gap-xs lg:flex-row lg:items-center lg:gap-sm">
			<input
				id="qa-assetTag"
				type="text"
				inputmode="numeric"
				autocomplete="off"
				placeholder={device.isTouch ? 'Scan or type a tag' : 'e.g., 001-044'}
				class="input w-full min-w-0 border-none bg-transparent px-0 font-record text-typed-entry focus:ring-0 lg:flex-1"
				value={typing ?? field.value}
				oninput={(e) => (typing = e.currentTarget.value)}
				onblur={() => void commit()}
				onkeydown={(e) => {
					if (e.key === 'Enter') {
						e.preventDefault();
						void commit();
					}
				}}
				aria-invalid={notice ? 'true' : undefined}
				aria-describedby={notice || moveFrom ? 'qa-assetTag-note' : undefined}
			/>
			{#if field.source && field.value}<SourceChip source={field.source} />{/if}
			{#if device.isTouch && field.value}
				<Button variant="text" size="sm" onclick={remove}>Remove tag</Button>
			{/if}
		</div>
		<CeilingWarning />
		{#if canShowPrint && (printTag || lastPrint)}
			<div class="flex flex-wrap items-center gap-sm">
				{#if printTag?.visible}
					<Button
						variant="text"
						size="sm"
						onclick={() => void printTag.print()}
						disabled={printerSettings.printDisabledReason !== null}
						loading={printTag.isPrinting}
					>
						<Printer size={16} />
						Print tag
					</Button>
				{/if}
				{#if lastPrint}
					<Button
						variant="text"
						size="sm"
						onclick={() => void tagPrint.reprintLast().catch(() => {})}
					>
						<span class="text-left">Reprint last ({describeTags(lastPrint)})</span>
					</Button>
				{/if}
			</div>
			{#if printTag?.visible && printerSettings.printDisabledReason}
				<PrinterReason />
			{/if}
		{/if}
		{#if moveFrom}
			<p
				id="qa-assetTag-note"
				class="flex flex-wrap items-center gap-sm pb-xs text-label text-ink-faded"
			>
				<span
					>· moves from <span class="font-semibold text-ink">{moveFrom.name}</span> on {add.writeWord ??
						'save'}</span
				>
				<Button variant="line" size="sm" onclick={() => form.setMoveFrom(null)}>Don't move</Button>
			</p>
		{:else if notice?.kind === 'held'}
			<p id="qa-assetTag-note" class="pb-xs text-label text-late-red" role="alert">
				Already on <span class="line-clamp-2 break-words font-semibold">{notice.holder.name}</span>
				<span class="mt-xs flex flex-wrap gap-sm">
					<Button variant="line" size="sm" onclick={() => void openHolder(notice.holder)}>
						{notice.holder.isLocation ? 'Open that location' : 'Open that item'}
					</Button>
					<Button variant="line" size="sm" onclick={() => add.assetTag.moveHere()}>
						Move tag here
					</Button>
				</span>
			</p>
		{:else if notice?.kind === 'refused'}
			<p id="qa-assetTag-note" class="pb-xs text-label text-late-red" role="alert">
				{notice.message}
			</p>
		{/if}
	</div>
</div>
