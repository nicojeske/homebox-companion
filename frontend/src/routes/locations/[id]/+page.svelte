<script lang="ts">
	/**
	 * The location page's place until it exists (spec #43, ticket #123 replaces this file): the
	 * links the Locations screen writes to `/locations/<id>` land on Search filtered to that
	 * location instead of dead-ending.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolveNavHref } from '$lib/navigation/config';
	import { searchHref } from '$lib/search/params';

	onMount(() => {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		void goto(resolveNavHref(searchHref({ loc: page.params.id })), { replaceState: true });
	});
</script>

<svelte:head>
	<title>Locations - Homebox Companion</title>
</svelte:head>
