<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A section divider tab (DESIGN.md, Components > Section divider tab): a filled tab, flush
	 * left, standing on a 3px ledge that runs the full width. 24px above, 8px to the content.
	 * An optional count follows the label; a drawer's guide words sit at the right end of the ledge.
	 * With an `id` it is a link target (`/settings#settings-printer`) that scrolls clear of the
	 * sticky top bar.
	 */
	interface Props {
		label: string;
		/** Shown after the label in 12px Faded Ink ("Needs a look 1"). */
		count?: number | string;
		/** First and last entry of the drawer below, e.g. "Cable box — Desk drawer". */
		guideWords?: string;
		/** Heading level of the label. */
		level?: 2 | 3;
		/** Drop the 24px top margin (first section on a screen or in a pane). */
		flush?: boolean;
		id?: string;
		/** Right-end controls on the ledge, e.g. a Select all text button. */
		actions?: Snippet;
	}

	let { label, count, guideWords, level = 2, flush = false, id, actions }: Props = $props();
</script>

<div
	class="flex items-end justify-between gap-[10px] border-b-[3px] border-tab-ledge font-interface {flush
		? 'mb-sm'
		: 'mb-sm mt-section'}"
>
	<svelte:element
		this={`h${level}`}
		{id}
		class="-mb-[3px] inline-flex h-[30px] shrink-0 scroll-mt-top-bar-clearance items-baseline gap-sm whitespace-nowrap rounded-section-tab bg-tab-ledge px-md pt-[6px] text-section-tab text-ink"
	>
		{label}
		{#if count !== undefined}
			<span class="text-caption font-medium text-ink-faded">{count}</span>
		{/if}
	</svelte:element>
	{#if guideWords || actions}
		<div class="flex min-w-0 items-center gap-sm pb-[3px]">
			{#if guideWords}
				<span class="truncate font-record text-guide-word text-ink-pencil">{guideWords}</span>
			{/if}
			{@render actions?.()}
		</div>
	{/if}
</div>
