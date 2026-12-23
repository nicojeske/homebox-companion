<script lang="ts">
	/**
	 * A scanned barcode that several items carry (Move task): pick the one in hand. Scans are
	 * refused by the task while this is open.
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
		onpick: (item: FiledItem) => void;
		onclose: () => void;
	}

	let { items, onpick, onclose }: Props = $props();

	function pick(match: BarcodeMatch) {
		onpick({ itemId: match.id, name: match.name, photoId: match.thumbnailId });
		onclose();
	}
</script>

<Sheet open={items !== null} title="Which one is it?" {onclose} focusSheet>
	<DrawerList ariaLabel="Items carrying this product barcode">
		{#each items ?? [] as match (match.id)}
			<ItemRow item={rowItemOf(match)} onclick={() => pick(match)} />
		{/each}
	</DrawerList>
</Sheet>
