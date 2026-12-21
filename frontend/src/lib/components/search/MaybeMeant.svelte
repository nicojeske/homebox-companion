<script lang="ts">
	/**
	 * Maybe you meant (spec #41, Results 5): up to 5 items similar in meaning when a typed query
	 * has few hits, in the same row style under their own header. A placeholder for #103 (which
	 * owns this file): it lists `maybe_meant` when the API answers it.
	 */
	import DrawerList from '$lib/components/DrawerList.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import ItemRow from '$lib/components/items/ItemRow.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { searchState } from '$lib/search/searchState.svelte';
</script>

{#if searchState.maybeMeant.length > 0 && searchState.settled}
	<section>
		<SectionTab label="Maybe you meant" />
		<DrawerList ariaLabel="Maybe you meant">
			{#each searchState.maybeMeant as item (item.id)}
				<ItemRow {item} href={resolveNavHref(`/items/${item.id}`)} />
			{/each}
		</DrawerList>
	</section>
{/if}
