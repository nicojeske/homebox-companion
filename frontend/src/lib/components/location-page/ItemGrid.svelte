<script lang="ts">
	/**
	 * The photo grid of the items here, A-Z: 3 columns on a phone, 4 from 1024px. `header` holds
	 * what sits above it (the switches); `empty` is the line shown when there is nothing to list.
	 */
	import type { Snippet } from 'svelte';
	import type { LocationPageItem } from '$lib/api/locations';
	import ItemCell from './ItemCell.svelte';

	interface Props {
		items: LocationPageItem[];
		/** Above the grid, in the same column (the switches, the "Showing gone" chip). */
		header?: Snippet;
		/** The words when `items` is empty. */
		emptyText?: string;
		/** Open a cell in the detail pane (wide screens). */
		onopen?: (id: string) => void;
		openId?: string | null;
	}

	let { items, header, emptyText = 'Nothing here.', onopen, openId = null }: Props = $props();
</script>

<section class="flex flex-col gap-sm" aria-label="Items here">
	{@render header?.()}
	{#if items.length > 0}
		<ul class="grid grid-cols-3 gap-sm lg:grid-cols-4 [[data-pane-mode=split]_&]:lg:grid-cols-3">
			{#each items as item (item.id)}
				<li class="flex min-w-0 flex-col">
					<ItemCell {item} {onopen} open={openId === item.id} />
				</li>
			{/each}
		</ul>
	{:else}
		<p
			class="rounded-card border border-dashed border-ink-pencil px-lg py-section text-center text-body text-ink-faded"
		>
			{emptyText}
		</p>
	{/if}
</section>
