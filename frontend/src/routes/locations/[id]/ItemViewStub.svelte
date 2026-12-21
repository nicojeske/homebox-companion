<script lang="ts">
	/** Test stand-in for the item page content in the detail pane. */
	let { itemId }: { itemId: string } = $props();
</script>

<div data-testid="detail">Detail of {itemId}</div>
