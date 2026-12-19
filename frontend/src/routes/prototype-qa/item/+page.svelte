<script lang="ts">
	// PROTOTYPE item page route: ?variant=A|B|C, state via the Simulate panel.
	import { qa } from '$lib/prototype/quickadd-item/state.svelte';
	import ItemA from '$lib/prototype/quickadd-item/ItemA.svelte';
	import ItemB from '$lib/prototype/quickadd-item/ItemB.svelte';
	import ItemC from '$lib/prototype/quickadd-item/ItemC.svelte';
</script>

{#if qa.variant === 'B'}<ItemB />{:else if qa.variant === 'C'}<ItemC />{:else}<ItemA />{/if}
