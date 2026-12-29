<script lang="ts">
	/**
	 * A scanned barcode that several items carry (Move task): pick the one in hand, by a tap or
	 * by scanning its tag. Other codes scanned meanwhile are handled once this closes.
	 */
	import type { BarcodeMatch } from '$lib/api/barcode';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import ItemRow from '$lib/components/items/ItemRow.svelte';
	import { rowItemOf } from '$lib/components/items/itemRow';
	import Sheet from '$lib/components/Sheet.svelte';
	import type { FiledItem } from '$lib/workflows/moveTask.svelte';

	interface Props {
		/** The items to pick from; null closes the sheet. */
		items: BarcodeMatch[] | null;
		/** Scans waiting for this to close. */
		held?: number;
		onpick: (item: FiledItem) => void;
		onclose: () => void;
	}

	let { items, held = 0, onpick, onclose }: Props = $props();

	function pick(match: BarcodeMatch) {
		onpick({ itemId: match.id, name: match.name, photoId: match.thumbnailId });
		onclose();
	}
</script>

<Sheet open={items !== null} title="Which one is it?" {onclose} focusSheet>
	{#if held > 0}
		<p class="pb-sm font-interface text-label text-ink-faded" role="status">
			{held}
			{held === 1 ? 'scan waits' : 'scans wait'} until you pick or close
		</p>
	{/if}
	<DrawerList ariaLabel="Items carrying this product barcode">
		{#each items ?? [] as match (match.id)}
			<ItemRow item={rowItemOf(match)} onclick={() => pick(match)} />
		{/each}
	</DrawerList>
</Sheet>
