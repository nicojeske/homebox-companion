<script lang="ts">
	/**
	 * The desk selection bar (DESIGN.md, Components > Selection): above the list once something is
	 * ticked, a 2px brass border and the brass wash. The count in bold, compact text Line buttons, a spacer, Delete in Late Red and a small ×
	 * that clears the selection. It sits in the list column (about 435px at 1440), so the buttons are tight and wrap to a second row at most.
	 * Buttons report `onaction(id)`.
	 */
	import { X } from 'lucide-svelte';
	import {
		actionLabel,
		DESK_BAR_ACTIONS,
		selectedLabel,
		type BulkActionHandler,
	} from '$lib/selection/actions';
	import { FOCUS_RING } from '$lib/components/partStyles';

	interface Props {
		count: number;
		onaction?: BulkActionHandler;
		onclear: () => void;
		/** Cleanup lists: "Dismiss · Won't tag this", a Line button after the others. */
		dismissLabel?: string;
	}

	let { count, onaction, onclear, dismissLabel }: Props = $props();

	/** How many action buttons share the count's row in the list column. */
	const FIRST_ROW = 4;
	const BUTTON = `inline-flex min-h-8 items-center rounded-control px-xs text-caption font-bold disabled:opacity-40 ${FOCUS_RING}`;
</script>

<div
	role="toolbar"
	aria-label="Selection"
	class="flex flex-wrap items-center gap-hairline rounded-control border-2 border-brass-fill bg-brass-wash px-sm py-xs font-interface"
>
	<strong class="mr-xs text-body text-ink">{selectedLabel(count)}</strong>
	{#each DESK_BAR_ACTIONS as id, i (id)}
		<!-- The first four sit with the count; Delete and × end that row (below), the rest wrap under. -->
		<button
			type="button"
			class="{BUTTON} border border-brass-ink text-brass-ink {i >= FIRST_ROW ? 'order-1' : ''}"
			disabled={count === 0}
			onclick={() => onaction?.(id)}
		>
			{actionLabel(id, 'desk')}
		</button>
	{/each}
	{#if dismissLabel}
		<button
			type="button"
			class="{BUTTON} order-1 border border-brass-ink text-brass-ink"
			aria-label={dismissLabel}
			title={dismissLabel}
			disabled={count === 0}
			onclick={() => onaction?.('dismiss')}
		>
			{dismissLabel.split(' · ')[0]}
		</button>
	{/if}
	<span class="flex-1"></span>
	<button
		type="button"
		class="{BUTTON} text-late-red"
		disabled={count === 0}
		onclick={() => onaction?.('delete')}
	>
		Delete
	</button>
	<button
		type="button"
		class="grid min-h-8 min-w-8 place-items-center rounded-control text-ink-faded hover:text-ink {FOCUS_RING}"
		aria-label="Clear selection"
		onclick={onclear}
	>
		<X size={16} aria-hidden="true" />
	</button>
</div>
