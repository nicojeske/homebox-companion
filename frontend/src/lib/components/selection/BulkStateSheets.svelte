<script lang="ts">
	/**
	 * The Lend and Gone sheets for a bulk selection (spec #44, #141): the item page's sheets, filled
	 * once, whose result becomes a bulk spec for the runner (`onpropose`). Gone has no price (set it
	 * on the item page). Another screen starts either by setting `lend` or `gone` to true: the Delete
	 * sheet's "Mark gone instead" binds `gone` for the same selection.
	 */
	import GoneSheet from '$lib/components/state-sheets/GoneSheet.svelte';
	import LendSheet from '$lib/components/state-sheets/LendSheet.svelte';
	import { goneSpec, lendSpec, type BulkActionSpec } from '$lib/services/bulkActions';

	interface Props {
		lend?: boolean;
		gone?: boolean;
		/** How many items are selected. */
		count: number;
		/** Their ids, for Gone's warning about what is inside them. */
		ids?: string[];
		onpropose: (spec: BulkActionSpec) => void;
	}

	let {
		lend = $bindable(false),
		gone = $bindable(false),
		count,
		ids = [],
		onpropose,
	}: Props = $props();
	const label = $derived(`${count} ${count === 1 ? 'item' : 'items'}`);
</script>

<LendSheet
	bind:open={lend}
	itemName={label}
	onlend={async (input) => {
		onpropose(lendSpec(input));
		return true;
	}}
/>
<GoneSheet
	bind:open={gone}
	itemName={label}
	{ids}
	withPrice={false}
	ongone={async (input) => {
		onpropose(goneSpec(input));
		return true;
	}}
/>
