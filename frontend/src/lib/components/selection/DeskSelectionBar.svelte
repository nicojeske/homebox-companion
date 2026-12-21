<script lang="ts">
	/**
	 * The desk selection bar (DESIGN.md, Components > Selection): above the list once something is
	 * ticked, a 2px brass border and the brass wash. The count in bold, small Line buttons with
	 * icons, a spacer, Delete in Late Red and a small × that clears the selection. Buttons report
	 * `onaction(id)`; `disabled` greys out the ones that cannot run on this selection.
	 */
	import { X } from 'lucide-svelte';
	import {
		actionLabel,
		DESK_BAR_ACTIONS,
		selectedLabel,
		type BulkActionHandler,
		type BulkActionId,
	} from '$lib/selection/actions';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { ACTION_ICONS } from './actionIcons';

	interface Props {
		count: number;
		onaction?: BulkActionHandler;
		onclear: () => void;
		disabled?: ReadonlySet<BulkActionId>;
	}

	let { count, onaction, onclear, disabled }: Props = $props();
</script>

<div
	role="toolbar"
	aria-label="Selection"
	class="flex flex-wrap items-center gap-sm rounded-control border-2 border-brass-fill bg-brass-wash px-pair py-sm font-interface"
>
	<strong class="mr-xs text-body text-ink">{selectedLabel(count)}</strong>
	{#each DESK_BAR_ACTIONS as id (id)}
		{@const Icon = ACTION_ICONS[id]}
		<Button variant="line" size="sm" disabled={disabled?.has(id)} onclick={() => onaction?.(id)}>
			<span class="inline-flex items-center gap-xs">
				<Icon size={14} aria-hidden="true" />
				{actionLabel(id, 'desk')}
			</span>
		</Button>
	{/each}
	<span class="flex-1"></span>
	{#snippet del()}
		{@const Icon = ACTION_ICONS.delete}
		<button
			type="button"
			class="inline-flex min-h-8 items-center gap-xs rounded-control px-sm text-label font-bold text-late-red disabled:opacity-50 {FOCUS_RING}"
			disabled={disabled?.has('delete')}
			onclick={() => onaction?.('delete')}
		>
			<Icon size={14} aria-hidden="true" />
			Delete
		</button>
	{/snippet}
	{@render del()}
	<button
		type="button"
		class="grid h-8 w-8 place-items-center rounded-control text-ink-faded hover:text-ink {FOCUS_RING}"
		aria-label="Clear selection"
		onclick={onclear}
	>
		<X size={16} aria-hidden="true" />
	</button>
</div>
