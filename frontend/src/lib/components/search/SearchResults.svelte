<script lang="ts">
	/**
	 * Search's results (spec #41, Results 3 and 4): while the index builds, "Indexing 320 of 850
	 * items…" over them; the section header naming what's listed ("Recently added", "12 results");
	 * then the drawer list of items in the shared row, 50 at a time, the next 50 loading as the end
	 * scrolls into view. On a mouse device the header carries a refresh icon and "Updated 3 min
	 * ago" (touch devices pull to refresh instead).
	 *
	 * The header names the view ("Lent out · 3 overdue", "Gone · 4"); a list in A-Z order (filters
	 * without a query) carries the guide words of the rows in view; under Lent out the third line reads
	 * the loan. Those rules are `resultsView` (lib/search); this renders them.
	 */
	import { onMount } from 'svelte';
	import { PackageSearch, RefreshCw } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import DrawerSkeleton from '$lib/components/DrawerSkeleton.svelte';
	import EmptyDrawer from '$lib/components/EmptyDrawer.svelte';
	import IndexingNote from '$lib/components/IndexingNote.svelte';
	import Loader from '$lib/components/Loader.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import ItemRow from '$lib/components/items/ItemRow.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';
	import { updatedAgo } from '$lib/search/freshness';
	import { loanLine } from '$lib/search/loanLine';
	import { hasFilters } from '$lib/search/params';
	import { resultsView } from '$lib/search/resultsView';
	import { searchCounts } from '$lib/search/counts.svelte';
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
	const view = $derived(
		resultsView({
			params,
			hits: searchState.hits,
			total: searchState.total,
			hasMore: searchState.hasMore,
			overdue: searchCounts.counts?.overdue ?? null,
		})
	);
	const label = $derived(view.label);
	const alphabetical = $derived(view.alphabetical);

	// Guide words: the first and last name among the rows in view.
	let listEl = $state<HTMLElement | null>(null);
	let span = $state<[number, number]>([0, 0]);
	function measureSpan(): void {
		const rows = listEl?.querySelectorAll('li');
		if (!rows || rows.length === 0) return;
		const top = 0;
		const bottom = window.innerHeight;
		let first = -1;
		let last = -1;
		rows.forEach((row, i) => {
			const r = row.getBoundingClientRect();
			if (r.bottom > top && r.top < bottom) {
				if (first < 0) first = i;
				last = i;
			}
		});
		if (first < 0) return;
		span = [first, last];
	}
	$effect(() => {
		if (!alphabetical) return;
		void searchState.hits.length;
		let frame = 0;
		const schedule = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(measureSpan);
		};
		schedule();
		window.addEventListener('scroll', schedule, { capture: true, passive: true });
		window.addEventListener('resize', schedule);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener('scroll', schedule, { capture: true });
			window.removeEventListener('resize', schedule);
		};
	});
	const guideWords = $derived.by(() => {
		if (!alphabetical) return undefined;
		const hits = searchState.hits;
		if (hits.length < 2) return undefined;
		const a = hits[Math.min(span[0], hits.length - 1)]?.name;
		const b = hits[Math.min(span[1], hits.length - 1)]?.name;
		return a && b ? `${a} — ${b}` : undefined;
	});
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
	{#if status?.building}<IndexingNote {status} class="mb-sm text-label text-ink-faded" />{/if}

	<SectionTab {label} {guideWords} flush actions={refreshAction} />

	{#if waiting && !searchState.error}
		<DrawerSkeleton rows={6} label="Searching" />
	{:else if searchState.error}
		<div
			class="flex flex-col items-center gap-md rounded-card border border-dashed border-ink-pencil px-lg py-section text-center font-interface"
		>
			<p class="text-body text-ink">{searchState.error}</p>
			<Button variant="line" onclick={() => searchState.submit()}>Try again</Button>
		</div>
	{:else if searchState.hits.length === 0}
		<EmptyDrawer icon={PackageSearch}>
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
		</EmptyDrawer>
	{:else}
		<div bind:this={listEl}>
			<DrawerList ariaLabel={label}>
				{#each searchState.hits as item (item.id)}
					{#snippet loan()}
						{#if item.state.loan}
							{@const line = loanLine(item.state.loan)}
							<span class="block text-label text-ink-faded" data-testid="loan-line"
								>{line.text}{#if line.overdue}<span class="font-bold text-late-red"
										>{line.overdue}</span
									>{/if}</span
							>
						{/if}
					{/snippet}
					<ItemRow
						{item}
						pathLinks
						href={onopen ? undefined : resolveNavHref(`/items/${item.id}`)}
						onclick={onopen ? () => onopen(item.id) : undefined}
						selected={openId === item.id}
						detail={view.loanLines && item.state.loan ? loan : undefined}
					/>
				{/each}
			</DrawerList>
		</div>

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
