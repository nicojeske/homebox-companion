<script lang="ts">
	/**
	 * Home (spec #37): a search field, the shortcut dividers and Recently added. Two
	 * columns from 1024px: search and shortcuts on the left, Recently added on the right.
	 * The phone goes Search, the Resume cards, Shortcuts, Recently added, Needs attention, Recent
	 * places (spec #192). One DOM: crossing 1024px moves the blocks, nothing remounts.
	 */
	import { onMount } from 'svelte';
	import { Inbox } from 'lucide-svelte';
	import { locations as locationsApi } from '$lib/api/locations';
	import { search as searchApi } from '$lib/api/search';
	import { getIsDemoModeExplicit } from '$lib/api/settings';
	import { cleanupCounts } from '$lib/cleanup/counts.svelte';
	import { cleanupCard } from '$lib/cleanup/homeCard';
	import { resolveNavHref } from '$lib/navigation/config';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { device } from '$lib/stores/device.svelte';
	import { searchCounts } from '$lib/search/counts.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import SearchField from '$lib/components/SearchField.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import ShortcutDivider from '$lib/components/ShortcutDivider.svelte';
	import AttentionCard from '$lib/components/AttentionCard.svelte';
	import DrawerSkeleton from '$lib/components/DrawerSkeleton.svelte';
	import EmptyDrawer from '$lib/components/EmptyDrawer.svelte';
	import IndexingNote from '$lib/components/IndexingNote.svelte';
	import ItemRow from '$lib/components/items/ItemRow.svelte';
	import {
		guideWords,
		homeShortcuts,
		lentCard,
		RECENT_COUNT,
		loadDraftSummary,
		loadShelfSummary,
		resumeDraftCard,
		resumeShelfCard,
	} from '$lib/components/home/home';
	import CleanupCard from '$lib/components/home/CleanupCard.svelte';
	import ResumeDraftCard from '$lib/components/home/ResumeDraftCard.svelte';
	import ResumeShelfCard from '$lib/components/home/ResumeShelfCard.svelte';
	import RecentPlaceCard from '$lib/components/home/RecentPlaceCard.svelte';
	import {
		loadRecentPlaces,
		recentPlaceEntries,
		type RecentPlace,
	} from '$lib/locations/recentPlaces';
	import type { DraftSummary } from '$lib/services/quickAddDraftStore';
	import type { ShelfSummary } from '$lib/services/shelfSessionStore';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import type { SearchHit, SearchIndexStatus } from '$lib/types';

	let query = $state('');
	let entries = $state<SearchHit[] | null>(null);
	let failed = $state(false);
	/** The index status; while the first build runs, Recently added fills in as it goes. */
	let status = $state<SearchIndexStatus | null>(null);

	/** Recent places: the location pages opened on this device that still exist. */
	let recentPlaces = $state<RecentPlace[]>([]);

	const shortcuts = $derived(
		homeShortcuts({
			deviceKind: device.kind,
			demo: getIsDemoModeExplicit(),
			printing: printerSettings.printingAvailable,
		})
	);
	/** Needs attention: the Lent out card (none while nothing is lent). */
	const lent = $derived(lentCard(searchCounts.counts));
	/** Needs attention: the Cleanup card (none while nothing is open or before the first answer). */
	const cleanup = $derived(cleanupCard(cleanupCounts.overview, { touch: device.isTouch }));
	/** Needs attention: the Quick-add draft, when one is stored on this device. */
	let draftSummary = $state<DraftSummary | null>(null);
	const resume = $derived(resumeDraftCard(draftSummary));
	/** Needs attention: the shelf scan session, touch only (the scan flow is touch only). */
	let shelfSummary = $state<ShelfSummary | null>(null);
	const resumeShelf = $derived(
		device.isTouch ? resumeShelfCard(shelfSummary, (id) => locationStore.pathOf(id)) : null
	);

	async function loadShelf(): Promise<void> {
		shelfSummary = await loadShelfSummary();
		if (shelfSummary?.location && locationStore.flatList.length === 0)
			await locationNavigator.loadTree();
	}

	async function discardShelf(): Promise<void> {
		await shelfSession.discard();
		shelfSummary = null;
	}
	type Block = 'search' | 'resume' | 'shortcuts' | 'recent' | 'attention' | 'places';
	/**
	 * The blocks in the order they are seen, which is the DOM and so the tab order: the phone top
	 * to bottom, the desk down the left column and then the right one.
	 */
	const order = $derived<Block[]>(
		device.isWide
			? ['search', 'attention', 'resume', 'places', 'shortcuts', 'recent']
			: ['search', 'resume', 'shortcuts', 'recent', 'attention', 'places']
	);
	/** Where each block sits in the desk's grid. */
	const CELLS: Record<Block, string> = {
		search: 'lg:col-start-1 lg:row-start-1',
		attention: 'lg:col-start-1 lg:row-start-2',
		resume: 'lg:col-start-1 lg:row-start-3',
		places: 'lg:col-start-1 lg:row-start-4',
		shortcuts: 'lg:col-start-1 lg:row-start-5',
		recent: 'lg:col-start-2 lg:row-span-6 lg:row-start-1',
	};
	const attention = $derived(lent !== null || cleanup !== null);
	const resuming = $derived(resume !== null || resumeShelf !== null);
	const words = $derived(entries ? guideWords(entries) : undefined);
	/** Typed detail under a divider: Print tags shows the number the next print takes. */
	const nextTag = $derived(printerSettings.nextTag);
	const details = $derived<Record<string, string | undefined>>({
		printTags: printerSettings.noneLeft
			? 'none left'
			: nextTag !== null
				? `next ${nextTag}`
				: undefined,
	});
	/** Why a divider's detail needs a look. */
	const looks = $derived<Record<string, string | undefined>>({
		printTags: printerSettings.noneLeft ? 'no tag numbers are left before 999-000' : undefined,
	});

	onMount(() => {
		const controller = new AbortController();
		let timer: ReturnType<typeof setTimeout> | undefined;
		// Recently added is Search's empty query: the newest items, with their state for the stamps.
		async function loadRecent(): Promise<void> {
			try {
				const res = await searchApi.query({ limit: RECENT_COUNT }, controller.signal);
				entries = res.hits;
				status = res.status;
				failed = false;
				// While the index builds, look again so the list fills in.
				if (res.status.building) timer = setTimeout(() => void loadRecent(), 1500);
			} catch {
				if (!controller.signal.aborted && entries === null) {
					failed = true;
					entries = [];
				}
			}
		}
		// Names and counts come from the overview; ids it does not have (deleted, another group) drop out.
		async function loadPlaces(): Promise<void> {
			const ids = loadRecentPlaces();
			if (ids.length === 0) return;
			try {
				const overview = await locationsApi.overview(controller.signal);
				recentPlaces = recentPlaceEntries(ids, overview.locations);
			} catch {
				// Recent places is a convenience: hidden when it cannot load.
			}
		}
		void (async () => {
			// Wait for auth initialization so an expired token is cleared before the guard runs
			await getInitPromise();
			if (!routeGuards.home()) return;
			if (printerSettings.printingAvailable) void printerSettings.ensureLoaded();
			void searchCounts.refresh();
			void cleanupCounts.refresh();
			void loadPlaces();
			void loadDraftSummary().then((s) => (draftSummary = s));
			void loadShelf();
			await loadRecent();
		})();
		return () => {
			controller.abort();
			clearTimeout(timer);
		};
	});
</script>

<svelte:head>
	<title>Home - Homebox Companion</title>
</svelte:head>

<h1 class="sr-only">Home</h1>

{#snippet searchBlock()}
	<SearchField bind:value={query} hint={device.isMouse} />
{/snippet}

<!-- On the desk the Resume cards sit under the Needs attention tab; the phone has them bare. -->
{#snippet attentionBlock()}
	{#if attention || (device.isWide && resuming)}
		<SectionTab label="Needs attention" />
	{/if}
	{#if attention}
		<div class="grid grid-cols-2 gap-pair">
			{#if lent}
				<AttentionCard
					title="Lent out"
					count={lent.count}
					of={lent.of}
					late={lent.late}
					breakdown={lent.breakdown}
					href={resolveNavHref('/search?state=lent')}
				/>
			{/if}
			{#if cleanup}
				<CleanupCard card={cleanup} />
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet resumeBlock()}
	{#if resuming}
		<div class="flex flex-col gap-pair {device.isWide ? (attention ? 'mt-pair' : '') : 'mt-md'}">
			{#if resumeShelf}
				<ResumeShelfCard
					card={resumeShelf}
					href={resolveNavHref(resumeShelf.href)}
					ondiscard={() => void discardShelf()}
				/>
			{/if}
			{#if resume}
				<ResumeDraftCard card={resume} href={resolveNavHref('/add')} />
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet placesBlock()}
	{#if recentPlaces.length > 0}
		<section aria-label="Recent places">
			<SectionTab label="Recent places" />
			<ul class="grid grid-cols-2 gap-sm">
				{#each recentPlaces as place (place.id)}
					<li class="flex flex-col">
						<RecentPlaceCard {place} href={resolveNavHref(`/locations/${place.id}`)} />
					</li>
				{/each}
			</ul>
		</section>
	{/if}
{/snippet}

{#snippet shortcutsBlock()}
	{#if shortcuts.length > 0}
		<SectionTab label="Shortcuts" />
		<div class="grid grid-cols-3 gap-sm">
			{#each shortcuts as s (s.id)}
				<ShortcutDivider
					tab={s.tabLabel}
					detail={details[s.id]}
					look={looks[s.id]}
					icon={s.icon}
					label={s.label}
					href={resolveNavHref(s.href)}
				/>
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet recentBlock()}
	<SectionTab label="Recently added" guideWords={words} />
	{#if entries === null}
		<DrawerSkeleton label="Loading recently added items" />
	{:else if entries.length === 0}
		<EmptyDrawer icon={Inbox}>
			{#if status?.building}
				<IndexingNote {status} class="text-body text-ink" />
			{:else}
				<p class="text-body text-ink">
					{failed ? 'Could not load recently added items.' : 'Nothing added yet.'}
				</p>
				{#if !failed}
					<p class="text-label text-ink-faded">Items you add to Homebox show up here.</p>
				{/if}
			{/if}
		</EmptyDrawer>
	{:else}
		<DrawerList ariaLabel="Recently added items">
			{#each entries as item (item.id)}
				<ItemRow {item} href={resolveNavHref(`/items/${item.id}`)} />
			{/each}
		</DrawerList>
	{/if}
{/snippet}

<!-- From 1024px a grid puts Recently added in the right column across every row, the rest
	stacked on the left (the last row takes the slack, so the left blocks stay together). -->
<div
	class="lg:grid lg:grid-cols-2 lg:grid-rows-[repeat(5,auto)_1fr] lg:items-start lg:gap-x-section"
>
	{#each order as block (block)}
		<div class={CELLS[block]}>
			{#if block === 'search'}
				{@render searchBlock()}
			{:else if block === 'resume'}
				{@render resumeBlock()}
			{:else if block === 'shortcuts'}
				{@render shortcutsBlock()}
			{:else if block === 'recent'}
				{@render recentBlock()}
			{:else if block === 'attention'}
				{@render attentionBlock()}
			{:else}
				{@render placesBlock()}
			{/if}
		</div>
	{/each}
</div>
