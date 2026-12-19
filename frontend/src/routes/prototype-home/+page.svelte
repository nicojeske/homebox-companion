<script lang="ts">
	// PROTOTYPE home route: renders the home screen of the active nav variant.
	import { protoNav } from '$lib/prototype/nav-home/state.svelte';
	import HomeA from '$lib/prototype/nav-home/HomeA.svelte';
	import HomeB from '$lib/prototype/nav-home/HomeB.svelte';
	import HomeC from '$lib/prototype/nav-home/HomeC.svelte';
</script>

{#if protoNav.variant === 'B'}
	<HomeB />
{:else if protoNav.variant === 'C'}
	<HomeC />
{:else}
	<HomeA />
{/if}
