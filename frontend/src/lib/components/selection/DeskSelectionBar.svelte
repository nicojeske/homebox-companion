<script lang="ts">
	/**
	 * The desk selection bar (DESIGN.md, Components > Selection): above the list once something is
	 * ticked, a 2px brass border and the brass wash. The count in bold, compact Line buttons with
	 * icons, a spacer, Delete in Late Red and a small × that clears the selection. It sits in the
	 * list column (about 435px at 1440), so the buttons are tight and wrap to a second row at most.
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
	import { ACTION_ICONS } from './actionIcons';

	interface Props {
		count: number;
		onaction?: BulkActionHandler;
		onclear: () => void;
	}

	let { count, onaction, onclear }: Props = $props();

	const DeleteIcon = ACTION_ICONS.delete;
	const BUTTON = `inline-flex min-h-8 items-center gap-xs rounded-control px-xs text-caption font-bold ${FOCUS_RING}`;
</script>

<div
	role="toolbar"
	aria-label="Selection"
	class="flex flex-wrap items-center gap-xs rounded-control border-2 border-brass-fill bg-brass-wash px-sm py-xs font-interface"
>
	<strong class="mr-xs text-body text-ink">{selectedLabel(count)}</strong>
	{#each DESK_BAR_ACTIONS as id (id)}
		{@const Icon = ACTION_ICONS[id]}
		<button
			type="button"
			class="{BUTTON} border border-brass-ink text-brass-ink"
			onclick={() => onaction?.(id)}
		>
			<Icon size={14} aria-hidden="true" />
			{actionLabel(id, 'desk')}
		</button>
	{/each}
	<span class="flex-1"></span>
	<button type="button" class="{BUTTON} text-late-red" onclick={() => onaction?.('delete')}>
		<DeleteIcon size={14} aria-hidden="true" />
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
