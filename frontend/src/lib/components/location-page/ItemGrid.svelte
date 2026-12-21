<script lang="ts">
	/**
	 * The photo grid of the items here, A-Z: 3 columns on a phone, 4 from 1024px (3 while the detail pane is open beside it). `header` holds
	 * what sits above it (the switches); `empty` is the line shown when there is nothing to list.
	 */
	import type { Snippet } from 'svelte';
	import type { LocationPageItem } from '$lib/api/locations';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import type { Selection } from '$lib/selection/selection.svelte';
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
		/** The grid shares the pane with an open detail: one column fewer. */
		compact?: boolean;
		/**
		 * The page's selection (spec #44): Select, Select all and the cells' checks. Select all takes
		 * `items`, which is what the grid shows (the page's two switches already applied).
		 */
		selection?: Selection<LocationPageItem>;
	}

	let {
		items,
		header,
		emptyText = 'Nothing here.',
		onopen,
		openId = null,
		compact = false,
		selection,
	}: Props = $props();

	const allTicked = $derived(selection?.isAllTicked(items.map((i) => i.id)) ?? false);
	const BUTTON = `min-h-touch rounded-control px-sm font-interface text-section-tab text-brass-ink ${FOCUS_RING}`;
</script>

<section class="flex flex-col gap-sm" aria-label="Items here">
	{@render header?.()}
	{#if selection && items.length > 0}
		<div class="flex justify-end gap-sm">
			{#if selection.active}
				<button
					type="button"
					class={BUTTON}
					onclick={() =>
						allTicked ? selection.untickAll(items.map((i) => i.id)) : selection.selectAll(items)}
				>
					{allTicked ? 'Clear all' : 'Select all'}
				</button>
			{:else}
				<button type="button" class={BUTTON} onclick={() => selection.enter()}>Select</button>
			{/if}
		</div>
	{/if}
	{#if items.length > 0}
		<ul class="grid grid-cols-3 gap-sm {compact ? '' : 'lg:grid-cols-4'}">
			{#each items as item (item.id)}
				<li class="flex min-w-0 flex-col">
					<ItemCell
						{item}
						{onopen}
						open={openId === item.id}
						selecting={selection?.active ?? false}
						ticked={selection?.has(item.id) ?? false}
						ontoggle={() => selection?.toggle(item)}
						onselect={selection
							? () => {
									selection.enter();
									selection.toggle(item);
								}
							: undefined}
					/>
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
