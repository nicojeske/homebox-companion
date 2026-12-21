<script lang="ts">
	/**
	 * Places (spec #41, Results 2): up to 3 locations whose name matches the query, each with its
	 * path and item count, above the items. Tapping one opens that location's page. Hidden when none
	 * match.
	 */
	import { MapPin } from 'lucide-svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';
	import { searchState } from '$lib/search/searchState.svelte';

	const places = $derived(searchState.settled ? searchState.places : []);
</script>

{#if places.length > 0}
	<section aria-label="Places">
		<SectionTab label="Places" flush />
		<ul
			class="divide-y divide-ruled-line rounded-card border border-card-edge bg-card-stock px-md py-hairline font-interface text-ink"
		>
			{#each places as place (place.id)}
				<li class="-mx-md">
					<!-- eslint-disable svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve() -->
					<a
						href={resolveNavHref(`/locations/${encodeURIComponent(place.id)}`)}
						class="flex min-h-touch w-full items-center gap-md px-md py-sm text-left transition-colors hover:bg-oak-raised/60 {FOCUS_RING}"
					>
						<span
							class="flex size-touch shrink-0 items-center justify-center rounded-control border border-card-edge bg-oak-raised text-ink-faded"
						>
							<MapPin size={18} aria-hidden="true" />
						</span>
						<span class="min-w-0 flex-1">
							<span class="block truncate font-record text-typed-entry text-ink">{place.name}</span>
							{#if place.path.length > 1}
								<span class="block truncate text-label text-ink-faded">
									{place.path
										.slice(0, -1)
										.map((s) => s.name)
										.join(' › ')}
								</span>
							{/if}
						</span>
						<span class="shrink-0 text-label text-ink-faded">
							{place.itemCount}
							{place.itemCount === 1 ? 'item' : 'items'}
						</span>
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</li>
			{/each}
		</ul>
	</section>
{/if}
