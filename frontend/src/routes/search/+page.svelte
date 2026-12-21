<script lang="ts">
	/**
	 * Search (spec #41, Search screen): the query and filters live in the URL, which this route
	 * hands to the search state on every change. It only composes the parts; the state lives in
	 * `$lib/search/searchState.svelte` and each part in `$lib/components/search/`:
	 * the field, the filter chips (#100), the typed-code row ("Open 001-281 · …", first under the
	 * filters), Did you mean, Places (#100), the results, and Maybe you meant (#103). Touch devices pull to refresh the index; mouse devices
	 * have the refresh icon on the results' header.
	 *
	 * From 1024px the list and detail (`ListDetail`, #101) wraps them: a result opens in the
	 * detail pane, the item page in one column (`ItemView`). Lent out and Gone are this route with
	 * `?state=lent|gone`, so they get the same panes.
	 *
	 * Selection (spec #44, #139): the screen owns one `Selection`, cleared when it is left. The
	 * phone's bar replaces the tabs (through `selectionBar`), the desk's sits above the results;
	 * both report presses to `onBulkAction`, which hands the action to the bulk runner (#140; the
	 * confirm and result sheets are mounted in the layout).
	 */
	import { onMount, untrack } from 'svelte';
	import { pushState } from '$app/navigation';
	import type { Snapshot } from '@sveltejs/kit';
	import { page } from '$app/state';
	import DeskSelectionBar from '$lib/components/selection/DeskSelectionBar.svelte';
	import OpenCodeRow from '$lib/components/OpenCodeRow.svelte';
	import PullToRefresh from '$lib/components/PullToRefresh.svelte';
	import ItemView from '$lib/components/item-page/ItemView.svelte';
	import ListDetail from '$lib/components/panes/ListDetail.svelte';
	import DidYouMean from '$lib/components/search/DidYouMean.svelte';
	import FilterChips from '$lib/components/search/FilterChips.svelte';
	import MaybeMeant from '$lib/components/search/MaybeMeant.svelte';
	import Places from '$lib/components/search/Places.svelte';
	import SearchQueryField from '$lib/components/search/SearchQueryField.svelte';
	import SearchResults from '$lib/components/search/SearchResults.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { device } from '$lib/stores/device.svelte';
	import { searchKey } from '$lib/search/params';
	import BulkDeleteSheet from '$lib/components/state-sheets/BulkDeleteSheet.svelte';
	import BulkStateSheets from '$lib/components/selection/BulkStateSheets.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import AddTagSheet from '$lib/components/state-sheets/AddTagSheet.svelte';
	import RemoveTagSheet from '$lib/components/state-sheets/RemoveTagSheet.svelte';
	import {
		addTagSpec,
		deleteSpec,
		moveSpec,
		notGoneSpec,
		returnedSpec,
		removeTagSpec,
		tagsOn,
		type BulkActionSpec,
		type BulkTarget,
	} from '$lib/services/bulkActions';
	import { bulkPrintTags } from '$lib/workflows/bulkPrintTags.svelte';
	import { bulkRunner } from '$lib/services/bulkRunner.svelte';
	import { isTagged } from '$lib/utils/assetId';
	import { locationStore } from '$lib/stores/locations.svelte';
	import type { BulkActionHandler } from '$lib/selection/actions';
	import { selectionBar } from '$lib/selection/phoneBar.svelte';
	import { Selection } from '$lib/selection/selection.svelte';
	import type { SearchHit } from '$lib/types';
	import { searchState } from '$lib/search/searchState.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';

	let ready = $state(false);
	let openId = $state<string | null>(null);
	let listScroll = $state(0);

	// Back from the item page (Open item page) comes back to the same open row.
	export const snapshot: Snapshot<{ openId: string | null; listScroll: number }> = {
		capture: () => ({ openId, listScroll }),
		restore: (value) => ({ openId, listScroll } = value),
	};

	const selection = new Selection<SearchHit>();

	let movePicking = $state(false);
	let lending = $state(false);
	let addTagPicking = $state(false);
	let removeTagPicking = $state(false);
	let deleting = $state(false);
	let goneOpen = $state(false);

	/** A hit as the bulk runner's target: what the confirm sheet can say before anything is written. */
	function targetOf(hit: SearchHit): BulkTarget {
		return {
			id: hit.id,
			name: hit.name,
			photoId: hit.thumbnailId,
			state: hit.state,
			parentId: hit.path.at(-1)?.id ?? null,
			tags: hit.tags,
		};
	}

	/** Propose the action to the runner; the failed and not done items stay selected. */
	function propose(spec: BulkActionSpec): void {
		bulkRunner.propose(spec, selection.items.map(targetOf), (unresolved) => {
			selection.retain(unresolved);
		});
	}

	/** What a bar button does. Later tickets add their actions here. */
	const onBulkAction: BulkActionHandler = (id) => {
		if (bulkRunner.running) return;
		if (id === 'move') movePicking = true;
		if (id === 'addTag') addTagPicking = true;
		if (id === 'removeTag') removeTagPicking = true;
		if (id === 'print') {
			void bulkPrintTags.start(
				selection.items.map((hit) => ({
					id: hit.id,
					name: hit.name,
					photoId: hit.thumbnailId,
					assetId: hit.assetId,
				}))
			);
		}
		if (id === 'gone') goneOpen = true;
		if (id === 'lend') lending = true;
		if (id === 'returned') propose(returnedSpec());
		if (id === 'notGone') propose(notGoneSpec());
		if (id === 'delete') deleting = true;
	};

	function hitOf(id: string): SearchHit | undefined {
		return (
			searchState.hits.find((h) => h.id === id) ?? searchState.maybeMeant.find((h) => h.id === id)
		);
	}

	// The phone's bar takes the tabs' place while select mode is on.
	$effect(() =>
		selectionBar.use(() =>
			!device.isWide && selection.active
				? { count: selection.count, onaction: onBulkAction, onleave: () => selection.leave() }
				: null
		)
	);

	// Back leaves select mode: it owns a same-page history entry (like the camera scan).
	let ownsEntry = false;
	$effect(() => {
		const on = !device.isWide && selection.active;
		untrack(() => {
			if (on && !ownsEntry) {
				pushState('', { ...page.state, selecting: true });
				ownsEntry = true;
			} else if (!on && ownsEntry) {
				ownsEntry = false;
				history.back();
			}
		});
	});
	$effect(() => {
		if (!page.state.selecting && ownsEntry) {
			ownsEntry = false;
			selection.leave();
		}
	});

	onMount(() => {
		let gone = false;
		void getInitPromise().then(() => {
			if (!gone && routeGuards.search()) ready = true;
		});
		return () => {
			gone = true;
			searchState.close();
			selection.leave();
		};
	});

	// Every URL Search lands on (open, typing, Back, a link) runs its search.
	$effect(() => {
		const url = page.url;
		// Opening reads and writes Search's state: only the URL is this effect's input.
		if (ready) untrack(() => searchState.open(url));
	});

	/** The rows Up / Down walk: the results, then Maybe you meant. */
	const ids = $derived([
		...searchState.hits.map((h) => h.id),
		...(searchState.settled ? searchState.maybeMeant.map((h) => h.id) : []),
	]);
</script>

<svelte:head>
	<title>Search - Homebox Companion</title>
</svelte:head>

<h1 class="sr-only">Search</h1>

<ListDetail
	{ids}
	bind:openId
	bind:listScroll
	key={searchKey(searchState.params)}
	hrefFor={(id) => resolveNavHref(`/items/${id}`)}
	onclear={() => searchState.clear()}
	ontoggle={(id) => {
		const hit = hitOf(id);
		if (hit) selection.toggle(hit);
	}}
>
	{#snippet list({ onopen, openId })}
		<PullToRefresh onRefresh={() => searchState.refresh()} enabled={device.isTouch}>
			<div class="flex flex-col gap-lg pb-section">
				<SearchQueryField />
				<FilterChips />
				<OpenCodeRow query={searchState.text} />
				<DidYouMean />
				<Places />
				{#if device.isWide && selection.count > 0}
					<DeskSelectionBar
						count={selection.count}
						onaction={onBulkAction}
						onclear={() => selection.clear()}
					/>
				{/if}
				<SearchResults {selection} {onopen} {openId} />
				<MaybeMeant {onopen} {openId} />
			</div>
		</PullToRefresh>
	{/snippet}
	{#snippet detail(id)}
		<ItemView
			itemId={id}
			layout="pane"
			onchanged={() => searchState.revalidate()}
			ondeleted={() => {
				openId = null;
				searchState.revalidate();
			}}
		/>
	{/snippet}
</ListDetail>

<LocationPickerSheet
	bind:open={movePicking}
	itemName="{selection.count} {selection.count === 1 ? 'item' : 'items'}"
	onpick={async (locationId) => {
		const name =
			locationStore.flatList.find((f) => f.location.id === locationId)?.location.name ??
			'the location';
		propose(moveSpec({ id: locationId, name }));
		return true;
	}}
/>

<AddTagSheet
	bind:open={addTagPicking}
	itemName="{selection.count} {selection.count === 1 ? 'item' : 'items'}"
	onpick={(tag) => {
		propose(addTagSpec(tag));
		return true;
	}}
/>

<RemoveTagSheet
	bind:open={removeTagPicking}
	itemName="{selection.count} {selection.count === 1 ? 'item' : 'items'}"
	tags={tagsOn(selection.items.map(targetOf))}
	onpick={(tag) => propose(removeTagSpec(tag))}
/>

<BulkDeleteSheet
	bind:open={deleting}
	names={selection.items.map((hit) => hit.name)}
	taggedCount={selection.items.filter((hit) => isTagged(hit.assetId)).length}
	onmarkgone={() => (goneOpen = true)}
	ondelete={() => {
		propose(deleteSpec());
		void bulkRunner.confirm();
	}}
/>

<BulkStateSheets
	bind:lend={lending}
	bind:gone={goneOpen}
	count={selection.count}
	onpropose={propose}
/>
