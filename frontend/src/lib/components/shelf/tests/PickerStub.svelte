<script lang="ts">
	let { open = $bindable() }: { open: boolean } = $props();
</script>

{#if open}<div data-testid="picker">picker</div>{/if}
