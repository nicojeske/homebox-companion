<script lang="ts">
	import { onMount, onDestroy, untrack } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Search, X, MapPin, Tag as TagIcon, Package, ScanLine } from 'lucide-svelte';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import PullToRefresh from '$lib/components/PullToRefresh.svelte';
	import Loader from '$lib/components/Loader.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import BleScannerChip from '$lib/components/BleScannerChip.svelte';
	import Button from '$lib/components/Button.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { browseWorkflow } from '$lib/workflows/browse.svelte';
	import { items as itemsApi, type BlobUrlResult } from '$lib/api';
	import { device } from '$lib/stores/device.svelte';
	import { bleScanner } from '$lib/services/bleScanner.svelte';
	import { scanToOpen } from '$lib/services/scanToOpen.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { registerSearchTarget } from '$lib/navigation/shortcuts';
	import { createLogger } from '$lib/utils/logger';

	const log = createLogger({ prefix: 'BrowsePage' });

	// Thumbnail blob URLs, keyed by item ID (revoked on destroy / when superseded)
	let thumbnailUrls = $state<Record<string, string>>({});
	let thumbnailRevokes: Record<string, () => void> = {};
	// Which thumbnailId is currently loaded per item, so a changed primary photo
	// (new thumbnailId, same item ID) triggers a reload instead of being skipped.
	let loadedThumbnailIds: Record<string, string> = {};

	let searchInputEl: HTMLInputElement | undefined = $state();
	let debounceTimer: ReturnType<typeof setTimeout> | undefined;
	let ready = $state(false);

	// `/` focuses this field on the phone (the desktop top bar takes it when it is on screen).
	$effect(() => (searchInputEl ? registerSearchTarget(searchInputEl) : undefined));

	// A query in the URL (`/browse?q=...`, from the shell's search) runs as the search.
	$effect(() => {
		const q = page.url.searchParams.get('q');
		if (!ready || q === null) return;
		untrack(() => {
			if (browseWorkflow.query === q) return;
			if (debounceTimer) clearTimeout(debounceTimer);
			browseWorkflow.setQuery(q);
			void browseWorkflow.search();
		});
	});

	// ---------------------------------------------------------------------------
	// BLE scanner lifecycle - listens live while this page is mounted, so a
	// scan opens the item / filters to the location without visiting /scan
	// first. Same pattern as /scan itself.
	// ---------------------------------------------------------------------------

	let unsubscribeScan: (() => void) | null = null;
	let destroyed = false;

	onMount(async () => {
		await getInitPromise();
		if (!routeGuards.browse()) return;
		if (destroyed) return;

		unsubscribeScan = bleScanner.onScan((text) => void scanToOpen.handle(text));

		ready = true;
		await browseWorkflow.ensureAuxData();
	});

	onDestroy(() => {
		destroyed = true;
		unsubscribeScan?.();
		if (debounceTimer) clearTimeout(debounceTimer);
		for (const revoke of Object.values(thumbnailRevokes)) revoke();
	});

	function handleQueryInput(value: string): void {
		browseWorkflow.setQuery(value);
		if (debounceTimer) clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => {
			void browseWorkflow.search();
		}, 300);
	}

	function clearQuery(): void {
		if (debounceTimer) clearTimeout(debounceTimer);
		browseWorkflow.reset();
		searchInputEl?.focus();
	}

	function selectLocation(location: { id: string; name: string }): void {
		browseWorkflow.setLocationFilter(location);
		if (debounceTimer) clearTimeout(debounceTimer);
		void browseWorkflow.search();
	}

	function selectTag(tag: { id: string; name: string }): void {
		browseWorkflow.setTagFilter(tag);
		if (debounceTimer) clearTimeout(debounceTimer);
		void browseWorkflow.search();
	}

	function removeLocationFilter(): void {
		browseWorkflow.setLocationFilter(null);
		void browseWorkflow.search();
	}

	function removeTagFilter(): void {
		browseWorkflow.setTagFilter(null);
		void browseWorkflow.search();
	}

	async function handleRefresh(): Promise<void> {
		await browseWorkflow.search();
	}

	// Load thumbnails for any newly-seen items, and reload if the primary photo changed
	$effect(() => {
		for (const item of browseWorkflow.items) {
			if (item.thumbnailId && loadedThumbnailIds[item.id] !== item.thumbnailId) {
				loadThumbnail(item.id, item.thumbnailId);
			}
		}
	});

	function loadThumbnail(itemId: string, thumbnailId: string): void {
		loadedThumbnailIds[itemId] = thumbnailId;
		itemsApi
			.getThumbnail(itemId, thumbnailId, { width: 256 })
			.then((result: BlobUrlResult) => {
				thumbnailRevokes[itemId]?.();
				thumbnailUrls = { ...thumbnailUrls, [itemId]: result.url };
				thumbnailRevokes[itemId] = result.revoke;
			})
			.catch((err) => {
				log.debug(`Failed to load thumbnail for item ${itemId}:`, err);
			});
	}
</script>

<AppContainer>
	<PullToRefresh onRefresh={handleRefresh}>
		<div class="flex min-h-screen flex-col gap-lg pb-section pt-sm">
			<!-- Header: the phone shell header already names the screen -->
			<div class="flex items-center justify-between gap-md">
				<div>
					<h1 class="font-interface text-headline text-ink {device.isWide ? '' : 'sr-only'}">
						Browse
					</h1>
					<p class="font-interface text-label text-ink-faded {device.isWide ? '' : 'sr-only'}">
						Search items, locations, and tags
					</p>
				</div>
				{#if device.isTouch}
					<div class="flex shrink-0 items-center gap-sm">
						<BleScannerChip />
						<a
							href={resolve('/scan')}
							aria-label="Scan a tag"
							title="Scan a tag"
							class="flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-control border border-card-edge bg-oak-raised text-ink transition-colors hover:border-ink-pencil {FOCUS_RING}"
						>
							<ScanLine size={20} />
						</a>
					</div>
				{/if}
			</div>

			<!-- Search input -->
			<div class="relative">
				<div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-md">
					<Search class="text-ink-faded" size={20} />
				</div>
				<input
					bind:this={searchInputEl}
					type="text"
					placeholder="Search everything..."
					value={browseWorkflow.query}
					oninput={(e) => handleQueryInput(e.currentTarget.value)}
					class="input-with-icon"
				/>
				{#if browseWorkflow.query}
					<button
						type="button"
						onclick={clearQuery}
						class="btn-icon-touch absolute inset-y-0 right-0"
						aria-label="Clear search"
					>
						<X size={18} />
					</button>
				{/if}
			</div>

			<!-- Active filter chips -->
			{#if browseWorkflow.locationFilter || browseWorkflow.tagFilter}
				<div class="flex flex-wrap gap-sm">
					{#if browseWorkflow.locationFilter}
						<Chip selected icon={MapPin} onclick={removeLocationFilter}>
							{browseWorkflow.locationFilter.name}
							<X size={12} />
						</Chip>
					{/if}
					{#if browseWorkflow.tagFilter}
						<Chip selected icon={TagIcon} onclick={removeTagFilter}>
							{browseWorkflow.tagFilter.name}
							<X size={12} />
						</Chip>
					{/if}
				</div>
			{/if}

			<!-- Location matches -->
			{#if browseWorkflow.matchingLocations.length > 0}
				<div>
					<SectionTab label="Locations" flush />
					<div class="flex flex-wrap gap-sm">
						{#each browseWorkflow.matchingLocations as flat (flat.location.id)}
							<span title={flat.path}>
								<Chip
									icon={MapPin}
									onclick={() => selectLocation({ id: flat.location.id, name: flat.location.name })}
								>
									{flat.displayName}
								</Chip>
							</span>
						{/each}
					</div>
				</div>
			{/if}

			<!-- Tag matches -->
			{#if browseWorkflow.matchingTags.length > 0}
				<div>
					<SectionTab label="Tags" flush />
					<div class="flex flex-wrap gap-sm">
						{#each browseWorkflow.matchingTags as tag (tag.id)}
							<Chip icon={TagIcon} onclick={() => selectTag({ id: tag.id, name: tag.name })}>
								{tag.name}
							</Chip>
						{/each}
					</div>
				</div>
			{/if}

			<!-- Items -->
			<div>
				{#if browseWorkflow.items.length > 0}
					<SectionTab
						label="Items"
						count={browseWorkflow.total > 0 ? browseWorkflow.total : undefined}
						flush
					/>
				{/if}

				{#if browseWorkflow.isLoading && browseWorkflow.items.length === 0}
					<div class="flex flex-col gap-sm">
						{#each Array(6) as _, i (i)}
							<div class="flex items-center gap-md border-b border-ruled-line py-[10px]">
								<Skeleton width="42px" height="42px" rounded="md" />
								<div class="flex-1 space-y-sm">
									<Skeleton width="60%" height="0.9rem" />
									<Skeleton width="40%" height="0.75rem" />
								</div>
							</div>
						{/each}
					</div>
				{:else if browseWorkflow.error}
					<div
						class="flex flex-col items-center gap-sm rounded-card border border-dashed border-card-edge py-isolate text-ink-faded"
					>
						<p class="font-interface text-body">{browseWorkflow.error}</p>
					</div>
				{:else if browseWorkflow.items.length === 0}
					<div
						class="flex flex-col items-center gap-md rounded-card border border-dashed border-card-edge py-isolate text-ink-faded"
					>
						<Package size={32} />
						{#if browseWorkflow.hasSearched}
							<p class="font-interface text-body">No items found.</p>
						{:else}
							<p class="font-interface text-body">Search for an item, location, or tag.</p>
						{/if}
					</div>
				{:else}
					<DrawerList ariaLabel="Items">
						{#each browseWorkflow.items as item (item.id)}
							<!-- The link stretches over the whole row (photo included); tag buttons sit above it -->
							<li class="relative flex items-center gap-md py-[10px]">
								<ItemPhoto src={thumbnailUrls[item.id]} alt="" size="entry" />
								<div class="min-w-0 flex-1">
									<a
										href={resolve('/items/[id]', { id: item.id })}
										class="block min-w-0 rounded-tag after:absolute after:inset-0 after:content-[''] {FOCUS_RING}"
									>
										<span class="line-clamp-2 font-record text-typed-entry text-ink">
											{item.name}{#if item.quantity > 1}<span
													class="ml-sm rounded-tag bg-ink-faded px-[6px] py-px align-[2px] font-interface text-caption font-bold text-oak"
													>{item.quantity} pcs</span
												>{/if}
										</span>
										{#if item.location}
											<span class="block truncate text-label text-ink-faded"
												>{item.location.name}</span
											>
										{/if}
									</a>
									{#if item.tags.length > 0}
										<div class="mt-xs flex flex-wrap gap-xs">
											{#each item.tags as tag (tag.id)}
												<button
													type="button"
													onclick={() => selectTag(tag)}
													class="relative z-10 rounded-tag border border-card-edge bg-oak-raised px-[6px] py-px font-interface text-caption text-ink-faded transition-colors hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
												>
													{tag.name}
												</button>
											{/each}
										</div>
									{/if}
								</div>
							</li>
						{/each}
					</DrawerList>

					{#if browseWorkflow.hasMore}
						<div class="mt-md flex justify-center">
							<Button
								variant="line"
								onclick={() => browseWorkflow.loadMore()}
								disabled={browseWorkflow.isLoadingMore}
							>
								{#if browseWorkflow.isLoadingMore}
									<Loader size="sm" />
								{:else}
									Load more ({browseWorkflow.items.length} of {browseWorkflow.total})
								{/if}
							</Button>
						</div>
					{/if}
				{/if}
			</div>
		</div>
	</PullToRefresh>
</AppContainer>
