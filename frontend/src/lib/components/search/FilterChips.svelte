<script lang="ts">
	/**
	 * Search's filter chips (spec #41, Search screen > Top). A placeholder until the Tags /
	 * Location / State chips land (#100, which owns this file): for now it only shows a filter the
	 * URL already sets (a location scan, a shared link) as a removable chip, so no filter is ever
	 * hidden. Names come from the results' paths and Tags.
	 */
	import { X } from 'lucide-svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { searchState } from '$lib/search/searchState.svelte';

	const params = $derived(searchState.params);

	const locationName = $derived.by(() => {
		if (!params.loc) return null;
		for (const hit of searchState.hits) {
			const seg = hit.path.find((s) => s.id === params.loc);
			if (seg) return seg.name;
		}
		return 'a location';
	});

	const tagNames = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local variable in a pure derivation
		const names = new Map<string, string>();
		for (const hit of searchState.hits) for (const t of hit.tags) names.set(t.id, t.name);
		return params.tags.map((id) => names.get(id) ?? 'a Tag');
	});
</script>

{#if params.loc || params.tags.length > 0 || params.state !== 'any'}
	<div class="flex flex-wrap gap-sm">
		{#if params.tags.length > 0}
			<Chip
				selected
				ariaLabel="Remove the Tag filter"
				onclick={() => searchState.setFilters({ tags: [], tagMode: 'all' })}
			>
				Tag: {tagNames.join(params.tagMode === 'any' ? ' or ' : ' and ')}
				<X size={14} aria-hidden="true" />
			</Chip>
		{/if}
		{#if params.loc}
			<Chip
				selected
				ariaLabel="Remove the Location filter"
				onclick={() => searchState.setFilters({ loc: null })}
			>
				In: {locationName}
				<X size={14} aria-hidden="true" />
			</Chip>
		{/if}
		{#if params.state !== 'any'}
			<Chip
				selected
				ariaLabel="Remove the State filter"
				onclick={() => searchState.setFilters({ state: 'any' })}
			>
				{params.state === 'lent' ? 'Lent out' : 'Gone'}
				<X size={14} aria-hidden="true" />
			</Chip>
		{/if}
	</div>
{/if}
