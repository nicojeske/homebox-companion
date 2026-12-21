<script lang="ts">
	/**
	 * The path to a location: "Locations" (opens the screen), then each place above it; every
	 * segment is a link. The location itself is the page's heading, not a segment.
	 */
	import { ChevronRight } from 'lucide-svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import PlaceLink from '$lib/components/locations/PlaceLink.svelte';
	import { resolveNavHref } from '$lib/navigation/config';

	interface Props {
		/** The places above the location, Rooms first. */
		ancestors: { id: string; name: string }[];
	}

	let { ancestors }: Props = $props();

	const LINK = `relative rounded-tag py-xs underline-offset-2 hover:text-ink hover:underline ${FOCUS_RING} ${TOUCH_HIT_AREA}`;
	const PLACE = `relative py-xs underline-offset-2 hover:text-ink hover:underline ${TOUCH_HIT_AREA}`;
</script>

<nav
	aria-label="Location path"
	class="flex min-w-0 flex-wrap items-center gap-hairline text-label text-ink-faded"
>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
	<a href={resolveNavHref('/locations')} class={LINK}>Locations</a>
	{#each ancestors as place (place.id)}
		<ChevronRight size={13} class="text-ink-pencil" aria-hidden="true" />
		<PlaceLink id={place.id} class={PLACE}>{place.name}</PlaceLink>
	{/each}
</nav>
