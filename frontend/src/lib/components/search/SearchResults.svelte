<script lang="ts">
	/**
	 * Search's results (spec #41, Results 3 and 4): while the index builds, "Indexing 320 of 850
	 * items…" over them; the section header naming what's listed ("Recently added", "12 results");
	 * then the drawer list of items in the shared row, 50 at a time, the next 50 loading as the end
	 * scrolls into view. On a mouse device the header carries a refresh icon and "Updated 3 min
	 * ago" (touch devices pull to refresh instead).
	 *
	 * #100 extends this file: guide words on the header and the Lent out view's header and loan line.
	 */
	import { onMount } from 'svelte';
	import { PackageSearch, RefreshCw } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import Loader from '$lib/components/Loader.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import ItemRow from '$lib/components/items/ItemRow.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';
	import { updatedAgo } from '$lib/search/freshness';
	import { hasFilters } from '$lib/search/params';
	import { searchState } from '$lib/search/searchState.svelte';
	import { device } from '$lib/stores/device.svelte';

	interface Props {
		/** Open a row in place instead of going to the item page (the desktop detail pane, #101). */
		onopen?: (id: string) => void;
		/** The row open in place (brass wash). */
		openId?: string | null;
	}

	let { onopen, openId = null }: Props = $props();

	const params = $derived(searchState.params);
	const status = $derived(searchState.status);
	const typed = $derived(params.q.trim() !== '');
	const recent = $derived(!typed && !hasFilters(params));
	const label = $derived(
		recent
			? 'Recently added'
			: `${searchState.total} ${searchState.total === 1 ? 'result' : 'results'}`
	);
	/** Nothing to show yet: the first answer for this search is on its way. */
	const waiting = $derived(searchState.hits.length === 0 && !searchState.settled);

	// "Updated 3 min ago" moves on by itself.
	let now = $state(Date.now());
	onMount(() => {
		const timer = setInterval(() => (now = Date.now()), 30_000);
		return () => clearInterval(timer);
	});
	const updated = $derived(updatedAgo(status?.updated_at, now));

	// The next 50 load as the end of the list comes into view.
	let sentinel = $state<HTMLElement | null>(null);
	const canObserve = typeof IntersectionObserver !== 'undefined';
	$effect(() => {
		if (!sentinel || !canObserve) return;
		// Observe anew whenever the list grows, so a still-visible end asks for more.
		void searchState.hits.length;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) void searchState.loadMore();
			},
			{ rootMargin: '600px 0px' }
		);
		observer.observe(sentinel);
		return () => observer.disconnect();
	});
</script>

{#snippet refreshAction()}
	{#if device.isMouse}
		{#if updated}<span class="whitespace-nowrap text-caption font-medium text-ink-pencil"
				>{updated}</span
			>{/if}
		<button
			type="button"
			onclick={() => void searchState.refresh()}
			disabled={searchState.refreshing}
			class="btn-icon-touch -my-sm"
			aria-label="Refresh the search index"
			title="Refresh: picks up edits made directly in Homebox"
		>
			<RefreshCw size={16} class={searchState.refreshing ? 'animate-spin' : ''} />
		</button>
	{/if}
{/snippet}

<section aria-busy={searchState.loading}>
	{#if status?.building}
		<p class="mb-sm font-interface text-label text-ink-faded" role="status">
			Indexing {status.indexed} of {status.total} items…
		</p>
	{/if}

	<SectionTab {label} flush actions={refreshAction} />

	{#if waiting && !searchState.error}
		<div
			class="divide-y divide-ruled-line rounded-card border border-card-edge bg-card-stock px-md py-hairline"
			role="status"
			aria-label="Searching"
		>
			{#each Array(6) as _, i (i)}
				<div class="flex items-center gap-md py-[10px]">
					<Skeleton width="42px" height="42px" rounded="sm" />
					<div class="flex-1 space-y-sm">
						<Skeleton width="60%" height="14px" />
						<Skeleton width="40%" height="12px" />
					</div>
				</div>
			{/each}
		</div>
	{:else if searchState.error}
		<div
			class="flex flex-col items-center gap-md rounded-card border border-dashed border-ink-pencil px-lg py-section text-center font-interface"
		>
			<p class="text-body text-ink">{searchState.error}</p>
			<Button variant="line" onclick={() => searchState.submit()}>Try again</Button>
		</div>
	{:else if searchState.hits.length === 0}
		<div
			class="flex flex-col items-center gap-sm rounded-card border border-dashed border-ink-pencil px-lg py-section text-center font-interface"
		>
			<PackageSearch size={24} class="text-ink-faded" aria-hidden="true" />
			<p class="text-body text-ink">
				{#if typed}
					Nothing matches “{params.q.trim()}”.
				{:else if recent}
					Nothing added yet.
				{:else}
					Nothing matches these filters.
				{/if}
			</p>
			{#if status?.building}
				<p class="text-label text-ink-faded">More shows up as the index fills.</p>
			{:else if typed}
				<p class="text-label text-ink-faded">Try fewer words, or another name for it.</p>
			{/if}
		</div>
	{:else}
		<DrawerList ariaLabel={label}>
			{#each searchState.hits as item (item.id)}
				<ItemRow
					{item}
					href={onopen ? undefined : resolveNavHref(`/items/${item.id}`)}
					onclick={onopen ? () => onopen(item.id) : undefined}
					selected={openId === item.id}
				/>
			{/each}
		</DrawerList>

		{#if searchState.hasMore}
			<div bind:this={sentinel} class="mt-md flex justify-center">
				{#if searchState.loadingMore || canObserve}
					<Loader size="sm" />
				{:else}
					<button
						type="button"
						onclick={() => void searchState.loadMore()}
						class="min-h-touch rounded-control px-md font-interface text-section-tab text-brass-ink {FOCUS_RING}"
					>
						Show more ({searchState.hits.length} of {searchState.total})
					</button>
				{/if}
			</div>
		{/if}
	{/if}
</section>
