<script lang="ts">
	/**
	 * The hero index card (variant C): breadcrumb, the name in large type, the description when set,
	 * the counts as one typed line and the brass Add here button. `gear` sits at the right end of
	 * the breadcrumb row; `actions` follows Add here in the action row.
	 */
	import type { Snippet } from 'svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import type { LocationPage } from '$lib/api/locations';
	import { countsLine } from '$lib/locations/page';
	import CatchAllMark from '$lib/components/locations/CatchAllMark.svelte';
	import LocationBreadcrumb from './LocationBreadcrumb.svelte';

	interface Props {
		location: LocationPage['location'];
		counts: LocationPage['counts'];
		/** Right end of the breadcrumb row (the settings gear). */
		gear?: Snippet;
		/** After Add here in the action row. */
		actions?: Snippet;
	}

	let { location, counts, gear, actions }: Props = $props();

	const ancestors = $derived(location.path.slice(0, -1));
</script>

<IndexCard lift>
	<div class="flex items-start justify-between gap-md">
		<LocationBreadcrumb {ancestors} />
		{@render gear?.()}
	</div>
	<div class="mt-xs flex flex-wrap items-center gap-x-sm">
		<h1 class="break-words font-record text-card-name text-ink">{location.name}</h1>
		{#if location.catchAll}
			<CatchAllMark size={20} />
			<span class="text-label text-ink-faded">Catch-all</span>
		{/if}
	</div>
	{#if location.description}
		<p class="text-body text-ink-faded">{location.description}</p>
	{/if}
	<p class="font-record text-typed-entry text-ink">{countsLine(counts)}</p>
	<div class="mt-sm flex flex-wrap items-center gap-sm">
		<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
		<a
			href={resolveNavHref(`/add?location=${location.id}`)}
			class="inline-flex min-h-button-primary items-center justify-center rounded-control bg-brass-fill px-lg text-button-label text-on-brass hover:bg-brass-fill/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
			>Add here</a
		>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{@render actions?.()}
	</div>
</IndexCard>
