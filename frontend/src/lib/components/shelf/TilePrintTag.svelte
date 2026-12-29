<script lang="ts">
	import { Printer } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import CeilingWarning from '$lib/components/CeilingWarning.svelte';
	import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
	import { showToast } from '$lib/stores/ui.svelte';
	import PrinterReason from '$lib/components/PrinterReason.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { ShelfTilePrintTag } from '$lib/workflows/shelfTilePrintTag.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import { tagPrint } from '$lib/workflows/tagPrint.svelte';

	/** Print tag on a one-thing tile (#169): hidden while it has a number, disabled as Asset tags & printing says. */
	let { tileId }: { tileId: string } = $props();

	const printTag = new ShelfTilePrintTag({
		record: () => shelfSession.record,
		update: (fn) => shelfSession.update(fn),
		reserve: (count) => printerSettings.reserve(count),
		print: (pairs, options) => tagPrint.print(pairs, options),
		reprintLastAction: () => tagPrint.reprintLastAction(),
		notify: (message, action) => showToast(message, 'success', UNDO_TOAST_MS, { action }),
		fail: (message) => showToast(message, 'error'),
	});
	// The reason line loads the settings (it shows until they are there).
	const reason = $derived(printerSettings.printDisabledReason);
</script>

{#if printTag.visible(tileId)}
	<Button
		variant="text"
		size="sm"
		full
		onclick={() => void printTag.print(tileId)}
		disabled={reason !== null}
		loading={printTag.printingTile === tileId}
	>
		<Printer size={16} aria-hidden="true" />
		Print tag
	</Button>
	{#if reason}<PrinterReason class="px-sm pb-xs" />{/if}
	<CeilingWarning class="px-sm pb-xs" />
{/if}
