<script lang="ts">
	/**
	 * The fix pane of a Cleanup row (spec #45): the item card, with the row's Dismiss in its kind's
	 * words. The fixes themselves (the Needs a look block, one at a time, duplicates...) plug in through
	 * `block`, which draws above the item card for the open row; this ticket leaves it empty. On the
	 * desk the pane closes with ×; the phone's fix is a pushed screen with Back instead.
	 */
	import type { Snippet } from 'svelte';
	import { X } from 'lucide-svelte';
	import type { ProblemRow } from '$lib/api/cleanup';
	import Button from '$lib/components/Button.svelte';
	import ItemView from '$lib/components/item-page/ItemView.svelte';
	import { kindOfProblem } from '$lib/cleanup/kinds';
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
	<div class="flex items-center justify-between gap-md">
		{#if row}
			<Button variant="line" size="sm" onclick={() => ondismiss(row)}
				>{kindOfProblem(row.kind).dismissLabel}</Button
			>
		{:else}
			<span></span>
		{/if}
		{#if onclose}
			<button
				type="button"
				onclick={onclose}
				class="btn-icon-touch text-ink-faded hover:text-ink"
				aria-label="Close"
				title="Close (Esc)"
			>
				<X size={20} />
			</button>
		{/if}
	</div>
	{#if row && block}{@render block(row)}{/if}
	<ItemView {itemId} layout="pane" {ondeleted} {onchanged} />
</div>
