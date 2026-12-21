<script lang="ts">
	/**
	 * Maybe you meant (spec #41, Results 5; ADR 0003): when a typed query has fewer than 5 hits,
	 * up to 5 items found by meaning ("Wasserkocher" finds the "Electric kettle"), after the
	 * results under their own header, in the shared row. The server leaves out the hits already
	 * shown and applies the filters; with semantic search off (`HBC_SEARCH_SEMANTIC=false`, or a
	 * model that failed to load; Settings > About says why) it sends none and this shows nothing.
	 */
	import DrawerList from '$lib/components/DrawerList.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import ItemRow from '$lib/components/items/ItemRow.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { searchState, type SearchState } from '$lib/search/searchState.svelte';

	interface Props {
		/** Open a row in place instead of going to the item page (the desktop detail pane, #101). */
		onopen?: (id: string) => void;
		/** The row open in place (brass wash). */
		openId?: string | null;
		/** The search whose suggestions these are (tests pass their own). */
		search?: SearchState;
	}

	let { onopen, openId = null, search = searchState }: Props = $props();
</script>

{#if search.maybeMeant.length > 0 && search.settled}
	<section aria-labelledby="search-maybe-meant">
		<SectionTab id="search-maybe-meant" label="Maybe you meant" flush />
		<DrawerList ariaLabel="Maybe you meant">
			{#each search.maybeMeant as item (item.id)}
				<ItemRow
					{item}
					href={onopen ? undefined : resolveNavHref(`/items/${item.id}`)}
					onclick={onopen ? () => onopen(item.id) : undefined}
					selected={openId === item.id}
				/>
			{/each}
		</DrawerList>
	</section>
{/if}
