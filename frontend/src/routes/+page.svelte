<script lang="ts">
	import { onMount } from 'svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { routeGuards } from '$lib/utils/routeGuard';

	onMount(async () => {
		// Wait for auth initialization so an expired token is cleared before the guard runs
		await getInitPromise();
		routeGuards.home();
	});
</script>

<svelte:head>
	<title>Home - Homebox Companion</title>
</svelte:head>

<h1 class="text-h1 text-neutral-100">Home</h1>
