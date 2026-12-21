<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { resolveNavHref } from '$lib/navigation/config';
	import Button from '$lib/components/Button.svelte';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { barcode, type BarcodeLookup, type BarcodeMatch } from '$lib/api/barcode';
	import { items as itemsApi } from '$lib/api/items';
	import type { ItemSearchResult } from '$lib/types';
	import {
		canLookUpAgain,
		lookupLineParts,
		matchCountLine,
		similarNamesQuery,
	} from '$lib/scan/barcodeResult';
	import { findSimilarItems } from '$lib/scan/similarNames';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { applyRouteGuard } from '$lib/utils/routeGuard';
	import { setHeaderTitle } from '$lib/stores/shell.svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { createLogger } from '$lib/utils/logger';

	const log = createLogger({ prefix: 'BarcodePage' });

	const SIMILAR_LIMIT = 8;

	const code = $derived(page.params.code ?? '');

	// Like the asset ID page, a scan destination with no Back link: the header names it.
	$effect(() => setHeaderTitle('Product barcode'));

	let authorised = $state(false);
	let matches = $state<BarcodeMatch[] | null>(null);
	let lookup = $state<BarcodeLookup | null>(null);
	let similar = $state<ItemSearchResult[]>([]);
	let error = $state<string | null>(null);
	let refreshing = $state(false);
	let thumbnails = $state<Record<string, string>>({});
	let revokes: Array<() => void> = [];
	let destroyed = false;
	let loadedCode: string | null = null;

	async function loadSimilar(lookedUp: BarcodeLookup | null): Promise<void> {
		const query = similarNamesQuery(lookedUp);
		if (!query) {
			similar = [];
			return;
		}
		try {
			const [found] = await Promise.all([
				findSimilarItems(
					query.title,
					query.brand,
					async (q) => (await itemsApi.search({ q, pageSize: SIMILAR_LIMIT })).items,
					SIMILAR_LIMIT
				),
				// Full location paths for the rows, as the matches show them.
				locationStore.flatList.length > 0
					? Promise.resolve()
					: locationNavigator.loadTree().catch(() => {
							// rows fall back to the direct location
						}),
			]);
			if (!destroyed) similar = found;
		} catch (err) {
			log.warn('Similar names search failed', err);
			similar = [];
		}
	}

	function loadThumbnail(itemId: string, thumbnailId: string | null | undefined): void {
		if (!thumbnailId || thumbnails[itemId]) return;
		itemsApi
			.getThumbnail(itemId, thumbnailId, { width: 256 })
			.then((result) => {
				if (destroyed) return result.revoke();
				revokes.push(result.revoke);
				thumbnails = { ...thumbnails, [itemId]: result.url };
			})
			.catch((err) => log.debug(`No thumbnail for ${itemId}`, err));
	}

	async function load(forCode: string): Promise<void> {
		matches = null;
		lookup = null;
		similar = [];
		error = null;
		try {
			const found = await barcode.items(forCode);
			if (destroyed || forCode !== code) return;
			matches = found.items;
			// The lookup only matters when no item carries the code; it spends UPCitemdb quota.
			if (found.items.length === 0) {
				lookup = await barcode.lookup(forCode);
				if (destroyed || forCode !== code) return;
				await loadSimilar(lookup);
			}
		} catch (err) {
			if (destroyed) return;
			log.error('Barcode page load failed', err);
			error = err instanceof Error ? err.message : 'Could not load this product barcode';
			matches ??= [];
		}
	}

	/** Look up again: skip the cache once and replace the entry. */
	async function lookUpAgain(): Promise<void> {
		refreshing = true;
		try {
			lookup = await barcode.lookup(code, { refresh: true });
			await loadSimilar(lookup);
		} catch (err) {
			log.warn('Look up again failed', err);
		} finally {
			refreshing = false;
		}
	}

	$effect(() => {
		const current = code;
		if (!current || loadedCode === current || !authorised) return;
		loadedCode = current;
		void load(current);
	});

	$effect(() => {
		for (const match of matches ?? []) loadThumbnail(match.id, match.thumbnailId);
		for (const item of similar) loadThumbnail(item.id, item.thumbnailId);
	});

	onMount(async () => {
		await getInitPromise();
		if (destroyed) return;
		authorised = applyRouteGuard({ auth: true });
	});

	onDestroy(() => {
		destroyed = true;
		for (const revoke of revokes) revoke();
	});

	function putOnItem() {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		void goto(resolveNavHref(`/barcode/${code}/put-on`));
	}

	function matchSub(match: BarcodeMatch): string {
		const path = match.path.map((segment) => segment.name).join(' › ');
		return match.archived ? (path ? `${path} · Archived` : 'Archived') : path;
	}
</script>

<svelte:head>
	<title>{code} - Homebox Companion</title>
</svelte:head>

<AppContainer>
	<div class="flex flex-col gap-lg pb-section pt-sm">
		<div>
			<h1 class="break-all font-record text-headline text-ink" data-testid="barcode-code">
				{code}
			</h1>
		</div>

		{#if matches === null}
			<div class="flex flex-col gap-sm" aria-busy="true">
				<Skeleton width="70%" height="1rem" />
				<Skeleton width="50%" height="1rem" />
			</div>
		{:else if matches.length > 0}
			<div>
				<SectionTab label={matches.length > 1 ? matchCountLine(matches.length) : 'Items'} flush />
				<DrawerList ariaLabel="Items carrying this product barcode">
					{#each matches as match (match.id)}
						<DrawerEntry
							name={match.name}
							sub={matchSub(match)}
							callNumber={match.assetId}
							photo={thumbnails[match.id]}
							href={resolve('/items/[id]', { id: match.id })}
						/>
					{/each}
				</DrawerList>
			</div>
		{:else}
			<section class="flex flex-col gap-md" aria-label="Lookup result">
				{#if lookup === null && !error}
					<Skeleton width="80%" height="1rem" />
				{:else if lookup}
					<p class="font-interface text-slip text-ink" data-testid="lookup-line">
						{#each lookupLineParts(lookup) as part, i (i)}{#if part.em}<em>{part.text}</em
								>{:else}{part.text}{/if}{/each}
					</p>
					{#if canLookUpAgain(lookup)}
						<button
							type="button"
							onclick={lookUpAgain}
							disabled={refreshing}
							class="min-h-touch self-start rounded-tag font-interface text-label text-brass-ink underline underline-offset-2 {FOCUS_RING}"
						>
							{refreshing ? 'Looking up…' : 'Look up again'}
						</button>
					{/if}
				{/if}
				{#if error}
					<p class="font-interface text-label text-late-red" role="alert">{error}</p>
				{/if}

				<!-- "Add as new item" stays hidden until Quick-add. -->
				<div class="flex flex-col gap-sm" data-testid="no-match-actions">
					<Button variant="line" onclick={putOnItem}>Put on an existing item</Button>
				</div>

				{#if similar.length > 0}
					<div>
						<SectionTab label="Similar names in your inventory" />
						<DrawerList ariaLabel="Similar names in your inventory">
							{#each similar as item (item.id)}
								<DrawerEntry
									name={item.name}
									sub={item.location
										? (locationStore.pathOf(item.location.id) ?? item.location.name)
										: undefined}
									callNumber={item.assetId}
									photo={thumbnails[item.id]}
									href={resolve('/items/[id]', { id: item.id })}
								/>
							{/each}
						</DrawerList>
					</div>
				{/if}
			</section>
		{/if}
	</div>
</AppContainer>
