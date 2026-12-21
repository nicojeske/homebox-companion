<script module lang="ts">
	/** How often the stand-in "loaded" an item: ItemView loads in an effect that reads `itemId`. */
	export const loads = { count: 0 };
</script>

<script lang="ts">
	/**
	 * Test stand-in for ItemView: the real one loads an item from the server. It carries the
	 * highlighted problem's Dismiss the way the Needs a look block does.
	 */
	let {
		itemId,
		ondismissproblem,
	}: { itemId: string; highlight?: string; ondismissproblem?: () => void } = $props();

	$effect(() => {
		void itemId;
		loads.count += 1;
	});
</script>

<p data-testid="item-view">Item card of {itemId}</p>
{#if ondismissproblem}<button type="button" onclick={ondismissproblem}>Dismiss problem</button>{/if}
