<script lang="ts">
	/**
	 * Add by name (Move task): the item search in a sheet, for items without a tag. Each pick is
	 * filed like a scan and marked "added"; the sheet stays open for more. Gone items are not
	 * listed; untagged ones come first (the picker's default order).
	 */
	import { SvelteSet } from 'svelte/reactivity';
	import ItemPicker from '$lib/components/items/ItemPicker.svelte';
	import { notTaggedMark, type PickerItem } from '$lib/components/items/itemPicker';
	import Sheet from '$lib/components/Sheet.svelte';
	import type { FiledItem } from '$lib/workflows/moveTask.svelte';

	interface Props {
		open: boolean;
		onpick: (item: FiledItem) => void;
	}

	let { open = $bindable(), onpick }: Props = $props();

	/** What was picked since the sheet opened. */
	const added = new SvelteSet<string>();
	$effect(() => {
		if (!open) added.clear();
	});

	function pick(item: PickerItem) {
		added.add(item.id);
		onpick({ itemId: item.id, name: item.name, photoId: item.thumbnailId ?? null });
	}
</script>

<Sheet bind:open title="Add by name" fixedHeight>
	<ItemPicker
		ariaLabel="Items to move"
		offer={(item) => item.state.status !== 'gone'}
		mark={(item) => (added.has(item.id) ? 'added' : notTaggedMark(item))}
		onpick={pick}
	/>
</Sheet>
