<script lang="ts">
	/**
	 * Add by name (Move task): the item search in a sheet, for items without a tag. Each pick is
	 * filed like a scan and marked "added"; the sheet stays open for more. Gone items are not
	 * listed; untagged ones come first (the picker's default order).
	 */
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import ItemPicker from '$lib/components/items/ItemPicker.svelte';
	import { notTaggedMark, type PickerItem } from '$lib/components/items/itemPicker';
	import Sheet from '$lib/components/Sheet.svelte';
	import { rowLine } from '$lib/move/rowText';
	import type { FiledItem, LogRow } from '$lib/workflows/moveTask.svelte';

	interface Props {
		open: boolean;
		/** Says where a pick goes: "Add to Workbench › Shelf A". */
		title?: string;
		/** How many codes the task has been given, and the last one's row (#213 M13). */
		scanned?: { count: number; row: LogRow | null };
		onpick: (item: FiledItem) => void;
	}

	let {
		open = $bindable(),
		title = 'Add by name',
		scanned = { count: 0, row: null },
		onpick,
	}: Props = $props();

	/** The count of scans when the sheet opened. */
	let before = $state<number | null>(null);
	$effect(() => {
		if (!open) before = null;
		else before ??= untrack(() => scanned.count);
	});
	const received = $derived(before === null ? 0 : scanned.count - before);
	const last = $derived.by(() => {
		const row = scanned.row;
		if (!row) return '';
		if (row.status === 'looking') return `looking up ${row.name}…`;
		const { before: way, what, after } = rowLine(row);
		return `${row.name}: ${way}${what}${after}`;
	});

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

<Sheet bind:open {title} fixedHeight>
	{#if received > 0}
		<p class="pb-sm font-interface text-label text-ink" role="status">
			{received}
			{received === 1 ? 'scan' : 'scans'} while this is open{last ? ` · ${last}` : ''}
		</p>
	{/if}
	<ItemPicker
		ariaLabel="Items to move"
		offer={(item) => item.state.status !== 'gone'}
		mark={(item) => (added.has(item.id) ? 'added' : notTaggedMark(item))}
		onpick={pick}
	/>
</Sheet>
