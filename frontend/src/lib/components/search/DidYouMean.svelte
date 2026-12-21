<script lang="ts">
	/**
	 * "Did you mean: drill?" (spec #41, Results 1): the query with misspelt words corrected, from
	 * the inventory's own words. Tapping it runs that query.
	 */
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { searchState } from '$lib/search/searchState.svelte';
</script>

{#if searchState.didYouMean && searchState.settled}
	<p class="font-interface text-body text-ink-faded">
		Did you mean:
		<button
			type="button"
			onclick={() => searchState.acceptSuggestion()}
			class="relative rounded-tag font-bold italic text-brass-ink underline decoration-1 underline-offset-2 hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
			>{searchState.didYouMean}</button
		>?
	</p>
{/if}
