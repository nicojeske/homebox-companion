<script lang="ts">
	import { LoaderCircle, RotateCcw } from 'lucide-svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { rowLine } from '$lib/move/rowText';
	import { resolveNavHref } from '$lib/navigation/config';
	import type { LogRow } from '$lib/workflows/moveTask.svelte';

	/**
	 * One filed card in the Move task's log (DESIGN.md, Move task > Filed cards): card stock,
	 * overlapping the one before by 2px, with the photo, the typed name on up to two lines, a
	 * sub-line (`rowLine`) and a line Undo. Looking-up and queued rows spin; a no-op row, or one
	 * changed again by a newer row (above) of the item, is grey without Undo; a failed row names
	 * its Destination and gives its reason in Late Red with Retry, or in grey without once the item
	 * has a newer row or the refusal is final; an undone card is 45% with its name struck. A row scanned again flashes.
	 * Tapping the photo or words of a row with an item opens that item; Back returns to the visit.
	 */
	interface Props {
		row: LogRow;
		/** Drop the card in (Card file motion): rows filed this visit. */
		fresh?: boolean;
		onundo: () => void;
		onretry: () => void;
	}

	let { row, fresh = false, onundo, onretry }: Props = $props();

	const line = $derived(rowLine(row));
	/** Failed and still to be dealt with: the reason is in Late Red. */
	const failed = $derived(row.status === 'failed' && !row.retired && !row.final);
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
	{#snippet face()}
		<ItemPhoto src={thumbnailUrl(row.itemId, row.photoId)} alt={row.name} size="entry" />
		<div class="min-w-0 flex-1">
			<p
				class="line-clamp-2 break-words font-record text-typed-entry {row.undone
					? 'text-ink-faded line-through'
					: row.status === 'noop' || row.changedAgain
						? 'text-ink-faded'
						: 'text-ink'}"
			>
				{row.status === 'looking' ? `Looking up ${row.name}…` : row.name}
			</p>
			{#if row.status !== 'looking'}
				<p
					data-testid="row-line"
					class="break-words font-interface text-label {failed
						? 'text-late-red'
						: 'text-ink-faded'}"
				>
					{line.before}<span
						class={failed
							? 'text-late-red'
							: row.highlight && row.status === 'done' && !row.undone && !row.changedAgain
								? 'font-bold text-brass-ink'
								: ''}
					>
						{line.what}
					</span>{line.after}
				</p>
			{/if}
		</div>
	{/snippet}
	{#if row.itemId && row.status !== 'looking'}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
		<a
			href={resolveNavHref(`/items/${row.itemId}`)}
			class="flex min-h-touch min-w-0 flex-1 items-center gap-md rounded-control {FOCUS_RING}"
		>
			{@render face()}
		</a>
	{:else}
		<div class="flex min-w-0 flex-1 items-center gap-md">{@render face()}</div>
	{/if}
	{#if row.status === 'queued' || row.status === 'looking'}
		<LoaderCircle
			size={18}
			class="shrink-0 animate-spin text-ink-faded"
			aria-label={row.status === 'queued' ? 'Filing' : 'Looking up'}
		/>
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
