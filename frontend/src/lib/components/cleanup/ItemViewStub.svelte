<script lang="ts">
	/** Test stand-in for ItemView: the real one loads an item from the server. */
	let { itemId }: { itemId: string } = $props();
</script>

<p data-testid="item-view">Item card of {itemId}</p>
