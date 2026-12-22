<script lang="ts">
	import { LoaderCircle, RotateCcw } from 'lucide-svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import type { LogRow } from '$lib/workflows/moveTask.svelte';

	/**
	 * One filed card in the Move task's log (DESIGN.md, Move task > Filed cards): card stock,
	 * overlapping the one before by 2px, with the photo, the typed name on up to two lines,
	 * "origin → destination · what changed" (no origin when the item kept its place or it isn't
	 * known) and a line Undo. Queued rows spin; a no-op row, or one changed again by a newer row
	 * (above) of the item, is grey without Undo; a failed row gives its reason in Late Red with
	 * Retry; an undone card is 45% with its name struck. A row scanned again flashes and says so.
	 */
	interface Props {
		row: LogRow;
		/** Drop the card in (Card file motion): rows filed this visit. */
		fresh?: boolean;
		onundo: () => void;
		onretry: () => void;
	}

	let { row, fresh = false, onundo, onretry }: Props = $props();

	/** The row stands as filed: not undone, nor changed again. */
	const stands = $derived(!row.undone && !row.changedAgain);
	const contents = $derived(
		stands && row.inside > 0
			? ` with ${row.inside} ${row.inside === 1 ? 'thing' : 'things'} inside`
			: ''
	);
	const again = $derived(
		stands && row.repeat && row.repeat.label !== row.label ? ` · ${row.repeat.label}` : ''
	);
</script>

<li
	data-testid="move-log-row"
	data-status={row.status}
	class="relative isolate -mt-hairline flex items-center gap-md rounded-card border border-card-edge bg-card-stock px-md py-sm first:mt-0 {fresh
		? 'animate-card-file'
		: ''} {row.undone ? 'opacity-45' : ''}"
>
	{#key row.repeat?.times}
		{#if row.repeat}
			<span
				data-testid="row-flash"
				class="pointer-events-none absolute inset-0 -z-10 rounded-card bg-brass-wash opacity-0 animate-row-flash"
			></span>
		{/if}
	{/key}
	<ItemPhoto src={thumbnailUrl(row.itemId, row.photoId)} alt={row.name} size="entry" />
	<div class="min-w-0 flex-1">
		<p
			class="line-clamp-2 break-words font-record text-typed-entry {row.undone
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
			<p class="break-words font-interface text-label text-ink-faded">
				→ {row.destination} · filing…
			</p>
		{:else}
			<p class="break-words font-interface text-label text-ink-faded">
				{row.origin ? `${row.origin} ` : ''}→ {row.destination} ·
				<span
					class={row.highlight && row.status === 'done' && !row.undone
						? 'font-bold text-brass-ink'
						: ''}
				>
					{row.undone ? 'undone' : row.changedAgain ? 'changed again above' : row.label}
				</span>{contents}{again}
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
