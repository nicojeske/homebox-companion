<script lang="ts">
	/** The sub-location tiles: 2 columns on a phone, 3 from 1024px. `extra` adds a last tile. */
	import type { Snippet } from 'svelte';
	import type { LocationPage } from '$lib/api/locations';
	import SubLocationTile from './SubLocationTile.svelte';

	interface Props {
		tiles: LocationPage['subLocations'];
		/** A tile after the last one (the dashed + New tile). */
		extra?: Snippet;
	}

	let { tiles, extra }: Props = $props();
</script>

{#if tiles.length > 0 || extra}
	<ul
		aria-label="Sub-locations"
		class="grid grid-cols-2 gap-md lg:grid-cols-3 [[data-pane-mode=split]_&]:lg:grid-cols-2"
	>
		{#each tiles as tile (tile.id)}
			<li class="flex"><SubLocationTile {tile} /></li>
		{/each}
		{#if extra}<li class="flex">{@render extra()}</li>{/if}
	</ul>
{/if}
