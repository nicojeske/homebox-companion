<script lang="ts">
	/**
	 * The count at the right of a Lent out, Gone or Cleanup entry (sidebar and More sheet; Cleanup's is capped at 99+ and absent at zero): the number
	 * typed, and for Lent out "2 late" in Late Red while a loan is overdue. Nothing for other
	 * entries and until the first answer.
	 */
	import { cleanupCounts } from '$lib/cleanup/counts.svelte';
	import { capCount } from '$lib/cleanup/kinds';
	import { searchCounts } from '$lib/search/counts.svelte';
	import type { NavEntry } from '$lib/navigation/config';

	let { id }: { id: NavEntry['id'] } = $props();

	const count = $derived(
		id === 'lent'
			? searchCounts.lent
			: id === 'gone'
				? searchCounts.gone
				: id === 'cleanup' && cleanupCounts.total
					? capCount(cleanupCounts.total)
					: null
	);
	const late = $derived(id === 'lent' ? searchCounts.overdue : 0);
</script>

{#if count !== null}
	<span class="flex shrink-0 items-baseline gap-sm font-interface text-label font-bold">
		{#if late > 0}
			<span class="text-late-red">{late} late</span>
		{/if}
		<span class="font-record text-guide-word font-normal text-ink-faded">{count}</span>
	</span>
{/if}
