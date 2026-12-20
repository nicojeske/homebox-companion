<script lang="ts">
	import type { Snippet } from 'svelte';
	import IndexCard from './IndexCard.svelte';

	/**
	 * The attention card shell (DESIGN.md, Components > Index card): an index card with a title
	 * (and optional mini stamp) in the head line, then the Count, then a 13px Faded Ink breakdown.
	 * Two sit side by side on Home (`grid grid-cols-2 gap-[10px]`). Later specs fill it (Cleanup,
	 * Lent out).
	 */
	interface Props {
		title: string;
		count: number;
		/** The smaller "of 3" beside the count. */
		of?: number;
		/** The count is overdue: it turns Late Red. */
		late?: boolean;
		/** "to fix · Basement 5 · Office 4 · 3 more". */
		breakdown?: string;
		/** Right side of the head line, usually a mini Stamp. */
		aside?: Snippet;
		href?: string;
		onclick?: () => void;
	}

	let { title, count, of, late = false, breakdown, aside, href, onclick }: Props = $props();
</script>

<IndexCard {title} {aside} {href} {onclick}>
	<span
		class="mb-[6px] mt-gutter font-interface text-count tabular-nums {late
			? 'text-late-red'
			: 'text-ink'}"
	>
		{count}
		{#if of !== undefined}
			<small class="text-[20px] font-semibold tracking-normal text-ink-faded">of {of}</small>
		{/if}
	</span>
	{#if breakdown}
		<span class="text-label text-ink-faded">{breakdown}</span>
	{/if}
</IndexCard>
