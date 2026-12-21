<script lang="ts">
	/**
	 * The desktop top bar (DESIGN.md, Desk layout): the screen title (Headline) and a search field
	 * up to 560px wide with a "/" key hint. Submitting opens Search with the query; `/` anywhere
	 * focuses the field (`$lib/navigation/shortcuts`). On Search itself the page's own field
	 * searches as you type, so the bar leaves its field out. The collection selector sits at the right
	 * when the user has more than one collection, and the BLE pill on a touch device (a tablet).
	 */
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { collectionStore } from '$lib/stores/collection.svelte';
	import CollectionSelector from '$lib/components/CollectionSelector.svelte';
	import SearchField from '$lib/components/SearchField.svelte';
	import BleScannerPill from './BleScannerPill.svelte';

	let { title }: { title: string } = $props();

	const onSearch = $derived(page.url.pathname === resolve('/search'));
</script>

<header
	class="sticky top-0 z-30 flex items-center gap-section border-b border-card-edge bg-oak px-section py-md"
>
	<h1 class="min-w-40 truncate font-interface text-headline text-ink">{title}</h1>
	{#if !onSearch}
		<!-- A fresh, empty field on every screen. -->
		{#key page.url.pathname}
			<SearchField size="bar" primary class="max-w-top-bar-field flex-1" />
		{/key}
	{/if}
	<div class="ml-auto flex items-center gap-sm">
		{#if collectionStore.hasMultiple}<CollectionSelector />{/if}
		<BleScannerPill />
	</div>
</header>
