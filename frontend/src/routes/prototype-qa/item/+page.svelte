<script lang="ts">
	// PROTOTYPE item page route: ?variant=…, ?state=home|lent|overdue|gone, ?tagged=0; or the Simulate panel.
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { qa } from '$lib/prototype/quickadd-item/state.svelte';
	import ItemA from '$lib/prototype/quickadd-item/ItemA.svelte';
	import ItemB from '$lib/prototype/quickadd-item/ItemB.svelte';
	import ItemC from '$lib/prototype/quickadd-item/ItemC.svelte';
	import ItemW from '$lib/prototype/quickadd-item/ItemW.svelte';
	import ItemW1 from '$lib/prototype/quickadd-item/ItemW1.svelte';
	import ItemW2 from '$lib/prototype/quickadd-item/ItemW2.svelte';
	import ItemW3 from '$lib/prototype/quickadd-item/ItemW3.svelte';
	onMount(() => {
		const st = page.url.searchParams.get("state");
		if (st === "home" || st === "lent" || st === "overdue" || st === "gone") qa.itemState = st;
		if (page.url.searchParams.get("tagged") === "0") qa.itemTagged = false;
	});
</script>

{#if qa.variant === 'W'}<ItemW />{:else if qa.variant === 'W1'}<ItemW1 />{:else if qa.variant === 'W2'}<ItemW2 />{:else if qa.variant === 'W3'}<ItemW3 />{:else if qa.variant === 'B'}<ItemB />{:else if qa.variant === 'C'}<ItemC />{:else}<ItemA />{/if}
