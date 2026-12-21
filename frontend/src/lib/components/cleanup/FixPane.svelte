<script lang="ts">
	/**
	 * The fix pane of a Cleanup row (spec #45): the item page's body (`ItemView`), whose Needs a
	 * look block rings the row's problem and carries its Dismiss in the kind's words. More fixes
	 * (one at a time, duplicates...) plug in through `block`, which draws above the item card for
	 * the open row. On the desk the pane closes with ×; the phone's fix is a pushed screen with
	 * Back instead.
	 */
	import type { Snippet } from 'svelte';
	import { X } from 'lucide-svelte';
	import type { ProblemRow } from '$lib/api/cleanup';
	import ItemView from '$lib/components/item-page/ItemView.svelte';
	import type { ItemDetail } from '$lib/types';

	interface Props {
		itemId: string;
		/** The row open, when the item is one of the open kind's rows. */
		row?: ProblemRow;
		/** The desk's ×. */
		onclose?: () => void;
		ondismiss: (row: ProblemRow) => void;
		ondeleted: () => void | Promise<void>;
		onchanged?: (item: ItemDetail) => void;
		/** What fixes the problem, above the item card. */
		block?: Snippet<[ProblemRow]>;
	}

	let { itemId, row, onclose, ondismiss, ondeleted, onchanged, block }: Props = $props();
</script>

<div class="flex flex-col gap-md">
	{#if onclose}
		<div class="flex justify-end">
			<button
				type="button"
				onclick={onclose}
				class="btn-icon-touch text-ink-faded hover:text-ink"
				aria-label="Close"
				title="Close (Esc)"
			>
				<X size={20} />
			</button>
		</div>
	{/if}
	{#if row && block}{@render block(row)}{/if}
	<ItemView
		{itemId}
		layout="pane"
		{ondeleted}
		{onchanged}
		highlight={row?.kind}
		ondismissproblem={row ? () => ondismiss(row) : undefined}
	/>
</div>
