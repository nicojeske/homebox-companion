<script lang="ts">
	/**
	 * Home's Cleanup card (spec #45, Needs attention): "n things to look at", the three biggest
	 * kinds and, on touch, a Walk chip for the Room with the most walk problems. The count and kinds
	 * open Cleanup; the Walk chip opens that Room's walk (a sibling link, never nested in the first).
	 */
	import Chip from '$lib/components/Chip.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import type { CleanupCard } from '$lib/cleanup/homeCard';
	import { cleanupHref } from '$lib/cleanup/kinds';
	import { walkHref } from '$lib/cleanup/rooms';
	import { resolveNavHref } from '$lib/navigation/config';

	let { card }: { card: CleanupCard } = $props();
</script>

<IndexCard title="Cleanup">
	<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
	<a
		href={resolveNavHref(cleanupHref())}
		class="flex flex-col rounded-tag text-left hover:text-brass-ink {FOCUS_RING}"
	>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
		<span class="mb-xs mt-gutter flex items-baseline gap-sm font-interface text-ink">
			<span class="text-count tabular-nums">{card.count}</span>
			<span class="text-body">{card.count === 1 ? 'thing' : 'things'} to look at</span>
		</span>
		<span class="text-label text-ink-faded">{card.breakdown}</span>
	</a>
	{#if card.walk}
		<span class="mt-sm flex">
			<Chip href={resolveNavHref(walkHref(card.walk.id))} ariaLabel="Walk {card.walk.name}"
				>Walk {card.walk.name} · {card.walk.count}</Chip
			>
		</span>
	{/if}
</IndexCard>
