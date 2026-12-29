<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { afterNavigate, goto, replaceState } from '$app/navigation';
	import BackLink from '$lib/components/BackLink.svelte';
	import { itemBackLink } from '$lib/navigation/itemBack';
	import { searchState } from '$lib/search/searchState.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import Button from '$lib/components/Button.svelte';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { barcode, type BarcodeLookup, type BarcodeMatch } from '$lib/api/barcode';
	import ItemRow from '$lib/components/items/ItemRow.svelte';
	import { rowItemOf } from '$lib/components/items/itemRow';
	import { search } from '$lib/api/search';
	import type { SearchHit } from '$lib/types';
	import {
		canLookUpAgain,
		lookupLineParts,
		matchCountLine,
		similarNamesQuery,
	} from '$lib/scan/barcodeResult';
	import { findSimilarItems } from '$lib/scan/similarNames';
	import { applyRouteGuard } from '$lib/utils/routeGuard';
	import { setHeaderTitle } from '$lib/stores/shell.svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { createLogger } from '$lib/utils/logger';

	const log = createLogger({ prefix: 'BarcodePage' });

	const SIMILAR_LIMIT = 8;

	const code = $derived(page.params.code ?? '');

	// Where the page was opened from, for the back link (kept on the history entry, as on the
	// item page). Another barcode page (the way back from "Put on") is not an origin.
	let cameFrom = $state<string | null>(null);
	afterNavigate(({ from, type }) => {
		if (type === 'popstate') {
			cameFrom = page.state.itemOrigin ?? null;
		} else if (from?.url && !from.url.pathname.startsWith('/barcode/')) {
			cameFrom = from.url.pathname + from.url.search;
			replaceState('', { ...page.state, itemOrigin: cameFrom });
		}
	});
	const backLink = $derived(itemBackLink(cameFrom, { searchHref: searchState.href }));

	$effect(() => setHeaderTitle('Product barcode'));

	let authorised = $state(false);
	let matches = $state<BarcodeMatch[] | null>(null);
	let lookup = $state<BarcodeLookup | null>(null);
	let similar = $state<SearchHit[]>([]);
	let error = $state<string | null>(null);
	let refreshing = $state(false);
	let destroyed = false;
	let loadedCode: string | null = null;

	async function loadSimilar(lookedUp: BarcodeLookup | null): Promise<void> {
		const query = similarNamesQuery(lookedUp);
		if (!query) {
			similar = [];
			return;
		}
		try {
			const found = await findSimilarItems(
				query.title,
				query.brand,
				async (q) => (await search.query({ q, limit: SIMILAR_LIMIT })).hits,
				SIMILAR_LIMIT
			);
			if (!destroyed) similar = found;
		} catch (err) {
			log.warn('Similar names search failed', err);
			similar = [];
		}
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

	onMount(async () => {
		await getInitPromise();
		if (destroyed) return;
		authorised = applyRouteGuard({ auth: true });
	});

	onDestroy(() => {
		destroyed = true;
	});

	function addAsNew() {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		void goto(resolveNavHref(`/add?barcode=${encodeURIComponent(code)}`));
	}

	function putOnItem() {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		void goto(resolveNavHref(`/barcode/${code}/put-on`));
	}
</script>

<svelte:head>
	<title>{code} - Homebox Companion</title>
</svelte:head>

<AppContainer>
	<div class="flex flex-col gap-lg pb-section pt-sm">
		<BackLink
			href={backLink.href}
			label={backLink.label}
			onclick={backLink.back ? () => history.back() : undefined}
		/>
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
						<ItemRow item={rowItemOf(match)} href={resolve('/items/[id]', { id: match.id })} />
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

				<div class="flex flex-col gap-sm" data-testid="no-match-actions">
					<Button variant="primary" onclick={addAsNew}>Add as new item</Button>
					<Button variant="line" onclick={putOnItem}>Put on an existing item</Button>
				</div>

				{#if similar.length > 0}
					<div>
						<SectionTab label="Similar names in your inventory" />
						<DrawerList ariaLabel="Similar names in your inventory">
							{#each similar as item (item.id)}
								<ItemRow {item} href={resolve('/items/[id]', { id: item.id })} />
							{/each}
						</DrawerList>
					</div>
				{/if}
			</section>
		{/if}
	</div>
</AppContainer>
