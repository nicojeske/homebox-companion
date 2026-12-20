<script lang="ts">
	/**
	 * The desktop top bar (DESIGN.md, Desk layout): the screen title (Headline) and a search field
	 * up to 560px wide with a "/" key hint. Submitting opens Search with the query; `/` anywhere
	 * focuses the field (`$lib/navigation/shortcuts`). The collection selector sits at the right
	 * when the user has more than one collection.
	 */
	import { Search } from 'lucide-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolveNavHref } from '$lib/navigation/config';
	import { registerSearchTarget, searchQuery } from '$lib/navigation/shortcuts';
	import { collectionStore } from '$lib/stores/collection.svelte';
	import CollectionSelector from '$lib/components/CollectionSelector.svelte';

	let { title }: { title: string } = $props();

	let input = $state<HTMLInputElement | null>(null);
	let focused = $state(false);

	// Search shows the query it is running, so the field never disagrees with the page; typing
	// overrides it until the next navigation.
	let query = $derived(
		page.url.pathname === '/browse' ? (page.url.searchParams.get('q') ?? '') : ''
	);

	$effect(() => (input ? registerSearchTarget(input, { primary: true }) : undefined));

	function submit(e: SubmitEvent) {
		e.preventDefault();
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved via resolveNavHref()
		void goto(resolveNavHref('/browse') + searchQuery(query));
		input?.blur();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') input?.blur();
	}
</script>

<header
	class="sticky top-0 z-30 flex items-center gap-section border-b border-card-edge bg-oak px-section py-md"
>
	<h1 class="min-w-40 truncate font-interface text-headline text-ink">{title}</h1>
	<form role="search" class="relative max-w-[560px] flex-1" onsubmit={submit}>
		<Search
			size={18}
			class="pointer-events-none absolute left-md top-1/2 -translate-y-1/2 text-ink-faded"
			aria-hidden="true"
		/>
		<input
			bind:this={input}
			bind:value={query}
			type="text"
			enterkeyhint="search"
			autocomplete="off"
			placeholder="Search the catalogue"
			aria-label="Search the catalogue"
			aria-keyshortcuts="/"
			onfocus={() => (focused = true)}
			onblur={() => (focused = false)}
			onkeydown={handleKeydown}
			class="min-h-[44px] w-full rounded-control border border-card-edge bg-card-stock pl-[42px] pr-[44px] font-interface text-body text-ink placeholder:text-ink-pencil focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-brass-ink"
		/>
		{#if !focused && !query}
			<kbd
				class="pointer-events-none absolute right-md top-1/2 -translate-y-1/2 rounded-tag border border-card-edge bg-oak px-[7px] font-record text-label text-ink-faded"
				aria-hidden="true">/</kbd
			>
		{/if}
	</form>
	{#if collectionStore.hasMultiple}
		<div class="ml-auto"><CollectionSelector /></div>
	{/if}
</header>
