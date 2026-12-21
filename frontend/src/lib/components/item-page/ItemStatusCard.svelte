<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import Slip from '$lib/components/Slip.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import { collectionStore } from '$lib/stores/collection.svelte';
	import { goneWords, loanWords } from '$lib/utils/itemState';
	import type { ItemState } from '$lib/types';

	/**
	 * The status card (spec #40, Status card; DESIGN.md, Slip): only while the item is lent or gone.
	 * Lent: "With Jonas since 12 Nov · due back 1 Dec", plus " · 18 days overdue" in Late Red with a
	 * red border, the big Returned and a small Edit loan. Gone: "Sold to Max for €40, 19 Dec 2026"
	 * (or "Gone · reason not recorded") and the big Not gone after all. Nothing at home: the card
	 * shows where it is.
	 */
	interface Props {
		state: ItemState;
		/** Edit loan was pressed: the page opens the Lend sheet, prefilled. */
		onedit?: () => void;
	}

	let { state, onedit }: Props = $props();

	const loan = $derived(state.status === 'lent' ? state.loan : null);
	const words = $derived(loan ? loanWords(loan) : null);
	const gone = $derived(
		state.status === 'gone' ? (state.gone ?? { reason: null, date: null }) : null
	);
</script>

{#if gone}
	<Slip status="withdrawn">
		{goneWords(gone, collectionStore.selectedGroup?.currency ?? null)}
		{#snippet action()}
			<Button
				full
				loading={itemDetailWorkflow.stateChanging}
				onclick={() => void itemDetailWorkflow.notGone()}>Not gone after all</Button
			>
		{/snippet}
	</Slip>
{:else if loan && words}
	<Slip status={loan.overdue ? 'overdue' : 'lent'}>
		With <b>{words.borrower}</b>{words.since}{words.due}{#if words.overdue}<b class="text-late-red"
				>{words.overdue}</b
			>{/if}
		{#snippet action()}
			<Button
				full
				loading={itemDetailWorkflow.stateChanging}
				onclick={() => void itemDetailWorkflow.returned()}>Returned</Button
			>
			{#if onedit}
				<Button full variant="text" size="sm" onclick={onedit}>Edit loan</Button>
			{/if}
		{/snippet}
	</Slip>
{/if}
