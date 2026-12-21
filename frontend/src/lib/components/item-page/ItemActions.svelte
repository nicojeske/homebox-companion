<script lang="ts">
	import { Archive, ArrowRightLeft, HandHelping } from 'lucide-svelte';
	import Chip from '$lib/components/Chip.svelte';
	import type { ItemDetail } from '$lib/types';

	/**
	 * The action chips under the item card (spec #40, Action chips): Move, Lend… (Edit loan…
	 * while the item is lent) and Gone… (hidden while the item is gone). Each opens one of the
	 * page's sheets.
	 */

	interface Props {
		item: ItemDetail;
		/** Move was pressed: the page opens the location picker. */
		onmove: () => void;
		/** Lend… / Edit loan… was pressed: the page opens the Lend sheet. */
		onlend: () => void;
		/** Gone… was pressed: the page opens the Gone sheet. */
		ongone: () => void;
	}

	let { item, onmove, onlend, ongone }: Props = $props();
</script>

<div class="flex flex-wrap gap-sm">
	<Chip icon={ArrowRightLeft} onclick={onmove}>Move</Chip>
	<Chip icon={HandHelping} onclick={onlend}
		>{item.state.status === 'lent' ? 'Edit loan…' : 'Lend…'}</Chip
	>
	{#if item.state.status !== 'gone'}
		<Chip icon={Archive} onclick={ongone}>Gone…</Chip>
	{/if}
</div>
