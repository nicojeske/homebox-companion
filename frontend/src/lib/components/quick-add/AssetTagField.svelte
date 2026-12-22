<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '$lib/components/Button.svelte';
	import { FIELD_LABEL, FIELD_LINE } from '$lib/components/partStyles';
	import { Printer } from 'lucide-svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { device } from '$lib/stores/device.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { tagPrint, describeTags } from '$lib/workflows/tagPrint.svelte';
	import { FIELD_LABELS } from '$lib/workflows/quickAddForm.svelte';
	import type { FieldsSession } from './fieldsSession';
	import SourceChip from './SourceChip.svelte';

	/**
	 * The Asset tag line (spec #42, #118). Touch: read-only, "Scan a spare tag" (scans arrive
	 * through the page's scan task). Mouse: a text field for a spare tag's number, read on Enter or
	 * leaving the field. Both go through `QuickAddAssetTag`: a spare tag fills the field, a held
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

	async function openHolder(): Promise<void> {
		if (notice?.kind !== 'held') return;
		if (notice.holder.isLocation) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			await goto(resolveNavHref(`/locations/${encodeURIComponent(notice.holder.id)}`));
		} else {
			await goto(resolve('/items/[id]', { id: notice.holder.id }));
		}
	}
</script>

<div class="{FIELD_LINE} min-h-touch content-start items-start border-b border-ruled-line py-xs">
	<label for="qa-assetTag" class={FIELD_LABEL}>{FIELD_LABELS.assetTag}</label>
	<div class="flex min-w-0 flex-col gap-xs">
		<div class="flex flex-col items-start gap-xs lg:flex-row lg:items-center lg:gap-sm">
			<input
				id="qa-assetTag"
				type="text"
				readonly={device.isTouch}
				placeholder={device.isTouch ? 'Scan a spare tag' : 'e.g., 001-044'}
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
		</div>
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
				<p class="text-caption text-ink-faded">{printerSettings.printDisabledReason}</p>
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
				Already on <span class="font-semibold">{notice.holder.name}</span>
				<span class="mt-xs flex flex-wrap gap-sm">
					<Button variant="line" size="sm" onclick={() => void openHolder()}>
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
