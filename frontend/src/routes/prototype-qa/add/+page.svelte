<script lang="ts">
	// PROTOTYPE quick-add route: ?variant=A|B|C, ?from=location|tag|barcode|edit, ?draft=1
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { qa } from '$lib/prototype/quickadd-item/state.svelte';
	import AddA from '$lib/prototype/quickadd-item/AddA.svelte';
	import AddB from '$lib/prototype/quickadd-item/AddB.svelte';
	import AddC from '$lib/prototype/quickadd-item/AddC.svelte';
	onMount(() => qa.setPreset(page.url.searchParams.get('from'), page.url.searchParams.get('draft') === '1'));
</script>

<!-- W (round 2) uses A's form, revised -->
{#if qa.variant === 'B'}<AddB />{:else if qa.variant === 'C'}<AddC />{:else}<AddA />{/if}
