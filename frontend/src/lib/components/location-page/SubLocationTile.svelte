<script lang="ts">
	/** A sub-location tile: a strip of up to four photos, the name, and the nested count or "empty". */
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import CatchAllMark from '$lib/components/locations/CatchAllMark.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';
	import ProblemBadge from '$lib/components/cleanup/ProblemBadge.svelte';
	import type { LocationPage } from '$lib/api/locations';

	interface Props {
		tile: LocationPage['subLocations'][number];
	}

	let { tile }: Props = $props();

	const cells = $derived(Array.from({ length: 4 }, (_, i) => tile.photos[i] ?? null));
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
<a
	href={resolveNavHref(`/locations/${tile.id}`)}
	class="flex min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-card-edge bg-card-stock shadow-card-lift transition-colors hover:border-ink-pencil {FOCUS_RING}"
>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
	<span class="grid aspect-[2/1] grid-cols-4 gap-hairline bg-card-edge" aria-hidden="true">
		{#each cells as photo, i (i)}
			{@const src = photo ? thumbnailUrl(photo.itemId, photo.imageId) : null}
			{#if src}
				<img {src} alt="" class="h-full w-full object-cover" draggable="false" />
			{:else}
				<span class="bg-tab-ledge"></span>
			{/if}
		{/each}
	</span>
	<span class="flex min-h-touch items-center justify-between gap-sm px-md py-xs">
		<span class="flex min-w-0 items-center gap-xs">
			<span class="line-clamp-2 min-w-0 break-words font-record text-typed-entry text-ink"
				>{tile.name}</span
			>
			{#if tile.catchAll}<CatchAllMark />{/if}
		</span>
		<span class="flex shrink-0 items-center gap-xs">
			<ProblemBadge count={tile.toFix} />
			{#if tile.nestedCount > 0}
				<span class="text-label text-ink-faded">{tile.nestedCount}</span>
			{:else}
				<span class="text-caption text-ink-pencil">empty</span>
			{/if}
		</span>
	</span>
</a>
