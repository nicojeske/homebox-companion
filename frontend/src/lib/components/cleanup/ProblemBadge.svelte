<script lang="ts">
	import { TriangleAlert } from 'lucide-svelte';

	/**
	 * The small problem badge on a location page's grid cell (spec #45): a cream warning mark
	 * and count with 3px corners (DESIGN.md, Bottom tabs: badges), the number of open Cleanup problems of the item, or
	 * of everything inside a sub-location. Nothing when there are none.
	 */
	let { count, label = 'to fix' }: { count: number; label?: string } = $props();
</script>

{#if count > 0}
	<span
		data-problem-badge
		class="inline-flex min-w-check items-center justify-center gap-hairline rounded-tag border border-card-edge bg-card-stock px-xs font-interface text-caption font-bold text-ink shadow-card-lift"
	>
		<TriangleAlert size={12} aria-hidden="true" />
		<span aria-hidden="true">{count}</span>
		<span class="sr-only">{count} {label}</span>
	</span>
{/if}
