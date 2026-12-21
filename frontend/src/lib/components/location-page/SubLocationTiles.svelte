<script lang="ts">
	/** The sub-location tiles: 2 columns on a phone, 3 from 1024px (2 while the detail pane is open beside them). `extra` adds a last tile. */
	import type { Snippet } from 'svelte';
	import type { LocationPage } from '$lib/api/locations';
	import SubLocationTile from './SubLocationTile.svelte';

	interface Props {
		tiles: LocationPage['subLocations'];
		/** A tile after the last one (the dashed + New tile). */
		extra?: Snippet;
		/** The tiles share the pane with an open detail: one column fewer. */
		compact?: boolean;
	}

	let { tiles, extra, compact = false }: Props = $props();
</script>

{#if tiles.length > 0 || extra}
	<ul aria-label="Sub-locations" class="grid grid-cols-2 gap-md {compact ? '' : 'lg:grid-cols-3'}">
		{#each tiles as tile (tile.id)}
			<li class="flex"><SubLocationTile {tile} /></li>
		{/each}
		{#if extra}<li class="flex">{@render extra()}</li>{/if}
	</ul>
{/if}
