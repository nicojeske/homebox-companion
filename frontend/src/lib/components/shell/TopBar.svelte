<script lang="ts">
	/**
	 * The desktop top bar (DESIGN.md, Desk layout): the screen title (Headline) and a search field
	 * up to 560px wide with a "/" key hint. Submitting opens Search with the query; `/` anywhere
	 * focuses the field (`$lib/navigation/shortcuts`). The collection selector sits at the right
	 * when the user has more than one collection.
	 */
	import { page } from '$app/state';
	import { collectionStore } from '$lib/stores/collection.svelte';
	import CollectionSelector from '$lib/components/CollectionSelector.svelte';
	import SearchField from '$lib/components/SearchField.svelte';

	let { title }: { title: string } = $props();

	// Search shows the query it is running, so the field never disagrees with the page; typing
	// overrides it until the next navigation.
	let query = $derived(
		page.url.pathname === '/browse' ? (page.url.searchParams.get('q') ?? '') : ''
	);
</script>

<header
	class="sticky top-0 z-30 flex items-center gap-section border-b border-card-edge bg-oak px-section py-md"
>
	<h1 class="min-w-40 truncate font-interface text-headline text-ink">{title}</h1>
	<SearchField bind:value={query} size="bar" primary class="max-w-[560px] flex-1" />
	{#if collectionStore.hasMultiple}
		<div class="ml-auto"><CollectionSelector /></div>
	{/if}
</header>
