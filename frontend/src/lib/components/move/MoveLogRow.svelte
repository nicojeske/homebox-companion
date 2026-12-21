<script lang="ts">
	import { LoaderCircle, RotateCcw } from 'lucide-svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import type { LogRow } from '$lib/workflows/moveTask.svelte';

	/**
	 * One filed card in the Move task's log (DESIGN.md, Move task > Filed cards): card stock,
	 * overlapping the one before by 2px, with the photo, typed name, "→ destination · what
	 * changed" and a line Undo. Queued rows spin; a no-op row, or one changed again by a newer row of the item, is grey without Undo; a failed row
	 * gives its reason in Late Red with Retry; an undone card is 45% with its name struck.
	 */
	interface Props {
		row: LogRow;
		/** Drop the card in (Card file motion): rows filed this visit. */
		fresh?: boolean;
		onundo: () => void;
		onretry: () => void;
	}

	let { row, fresh = false, onundo, onretry }: Props = $props();

	/** Brass text for the notes that end or switch a loan or bring an item back. */
	const highlighted = $derived(/returned|back|switched|ended/.test(row.label));
</script>

<li
	data-testid="move-log-row"
	data-status={row.status}
	class="-mt-hairline flex items-center gap-md rounded-card border border-card-edge bg-card-stock px-md py-sm first:mt-0 {fresh
		? 'animate-card-file'
		: ''} {row.undone ? 'opacity-45' : ''}"
>
	<ItemPhoto src={thumbnailUrl(row.itemId, row.photoId)} alt={row.name} size="entry" />
	<div class="min-w-0 flex-1">
		<p
			class="truncate font-record text-typed-entry {row.undone
				? 'text-ink-faded line-through'
				: row.status === 'noop' || row.changedAgain
					? 'text-ink-faded'
					: 'text-ink'}"
		>
			{row.name}
		</p>
		{#if row.status === 'failed'}
			<p class="font-interface text-label text-late-red">{row.reason}</p>
		{:else if row.status === 'queued'}
			<p class="font-interface text-label text-ink-faded">→ {row.destination} · filing…</p>
		{:else}
			<p class="truncate font-interface text-label text-ink-faded">
				→ {row.destination} ·
				<span
					class={highlighted && row.status === 'done' && !row.undone
						? 'font-bold text-brass-ink'
						: ''}
				>
					{row.undone ? 'undone' : row.changedAgain ? 'changed again below' : row.label}
				</span>
			</p>
		{/if}
	</div>
	{#if row.status === 'queued'}
		<LoaderCircle size={18} class="shrink-0 animate-spin text-ink-faded" aria-label="Filing" />
	{:else if row.canRetry}
		<button
			type="button"
			onclick={onretry}
			class="relative flex shrink-0 items-center gap-xs rounded-control border border-late-red px-md py-xs font-interface text-label font-bold text-late-red {FOCUS_RING} {TOUCH_HIT_AREA}"
		>
			<RotateCcw size={12} aria-hidden="true" /> Retry
		</button>
	{:else if row.canUndo}
		<button
			type="button"
			onclick={onundo}
			class="relative flex shrink-0 items-center gap-xs rounded-control border border-brass-ink px-md py-xs font-interface text-label font-bold text-brass-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
		>
			<RotateCcw size={12} aria-hidden="true" /> Undo
		</button>
	{/if}
</li>
