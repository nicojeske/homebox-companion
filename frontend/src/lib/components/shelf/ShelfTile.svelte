<script lang="ts">
	import { Barcode, Check, Plus, X } from 'lucide-svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { splitNumber } from '$lib/shelf/review';
	import { tileTag } from '$lib/shelf/numbers';
	import { takesScans } from '$lib/shelf/tiles';
	import type { ShelfTileRecord } from '$lib/services/shelfSessionStore';
	import { shelfCapture } from '$lib/workflows/shelfCapture.svelte';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import TilePhoto from './TilePhoto.svelte';
	import TilePrintTag from './TilePrintTag.svelte';

	/**
	 * One tile of Capture (spec #46): its photo (tap: the photos sheet), Remove and the codes
	 * scanned onto it. Only the marked tile carries its actions (what it is, Print tag or Remove
	 * tag, + photo), so two rows fit on a phone; another unread tile has one button that marks it.
	 * A read tile says what it was. A several-things tile holds one photo and no code.
	 */
	interface Props {
		tile: ShelfTileRecord;
		/** 1-based place in the grid. */
		position: number;
		/** The next scan goes here. */
		marked: boolean;
		/** Find items runs: the kind is what is being read, so it holds still. */
		reading: boolean;
		/** The photo limit is reached. */
		full: boolean;
		onphotos: () => void;
		onremove: () => void;
		ontake: () => void;
	}
	let { tile, position, marked, reading, full, onphotos, onremove, ontake }: Props = $props();

	const KINDS = [
		{ kind: 'one', label: 'One thing' },
		{ kind: 'several', label: 'Several things' },
	] as const;

	const tag = $derived(shelfSession.record ? tileTag(shelfSession.record, tile) : tile);
	const number = $derived(tag.number ? splitNumber(tag.number) : null);
</script>

<li
	data-tile={tile.id}
	class="relative overflow-hidden rounded-card bg-card-stock {marked
		? 'border-2 border-brass-ink'
		: 'border border-card-edge'}"
>
	<button
		type="button"
		class="relative block aspect-[3/2] w-full bg-oak-raised {FOCUS_RING}"
		aria-label="Tile {position}: {tile.photoIds.length} photo{tile.photoIds.length === 1
			? ''
			: 's'}, manage photos"
		onclick={onphotos}
	>
		{#key tile.photoIds[0]}
			<TilePhoto load={() => shelfSession.photoBlob(tile.photoIds[0])} />
		{/key}
		{#if tile.analysed}
			<span
				class="absolute bottom-xs left-xs flex size-6 items-center justify-center rounded-round bg-ok-green text-oak"
				role="img"
				aria-label="Read"
			>
				<Check size={14} aria-hidden="true" />
			</span>
		{/if}
		{#if number || tile.photoIds.length > 1}
			<span
				class="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-xs"
			>
				{#if number}
					<span
						class="min-w-0 flex-1 bg-card-stock/90 px-sm py-xs text-center font-record text-ink"
					>
						{#if number.head}<span class="block text-caption text-ink-faded">{number.head}</span
							>{/if}
						<span class="block text-call-number-lg underline">{number.tail}</span>
					</span>
				{/if}
				{#if tile.photoIds.length > 1}
					<span class="m-xs ml-auto shrink-0 rounded-tag bg-oak-raised/90 px-sm text-caption"
						>{tile.photoIds.length} photos</span
					>
				{/if}
			</span>
		{/if}
	</button>
	<span
		class="pointer-events-none absolute left-xs top-xs rounded-tag bg-oak-raised/90 px-sm text-caption"
		>{position}</span
	>
	<button
		type="button"
		class="absolute right-0 top-0 flex min-h-touch min-w-touch items-center justify-center bg-oak-raised/90 text-ink-faded {FOCUS_RING}"
		aria-label="Remove tile {position}"
		onclick={onremove}
	>
		<X size={18} aria-hidden="true" />
	</button>
	{#if tile.analysed}
		<p class="border-t border-ruled-line px-sm py-xs text-caption text-ink-faded">
			{KINDS.find((k) => k.kind === tile.kind)?.label}
		</p>
	{/if}
	{#if tile.barcode}
		<p class="flex items-center gap-xs border-t border-ruled-line pl-sm text-caption">
			<Barcode size={14} class="shrink-0 text-ink-pencil" aria-hidden="true" />
			<span class="sr-only">Product barcode</span>
			<span class="min-w-0 flex-1 break-all py-xs font-record">{tile.barcode}</span>
			{#if marked}
				<button
					type="button"
					class="flex min-h-touch min-w-touch shrink-0 items-center justify-center text-ink-faded {FOCUS_RING}"
					aria-label="Remove product barcode from tile {position}"
					disabled={reading}
					onclick={() => shelfCapture.removeBarcode(tile.id)}
				>
					<X size={14} aria-hidden="true" />
				</button>
			{/if}
		</p>
	{/if}
	{#if tag.number && tag.moveFrom}
		<p class="border-t border-ruled-line px-sm py-xs text-caption text-ink-faded">
			{tag.number} · moves from {tag.moveFrom.name} on Submit all
		</p>
	{/if}
	{#if marked}
		<p class="border-t border-ruled-line px-sm py-xs text-caption text-brass-ink">
			{tile.kind === 'one' ? 'Next scan goes here' : 'Takes no tag'}
		</p>
		<div
			class="grid grid-cols-2 border-t border-ruled-line"
			role="group"
			aria-label="Tile {position} holds"
		>
			{#each KINDS as { kind, label } (kind)}
				<button
					type="button"
					class="min-h-touch px-xs text-caption disabled:opacity-60 {FOCUS_RING} {tile.kind === kind
						? 'bg-brass-wash font-semibold text-brass-ink'
						: 'text-ink-faded'}"
					aria-pressed={tile.kind === kind}
					disabled={reading}
					onclick={() => shelfCapture.setKind(tile.id, kind)}
				>
					{label}
				</button>
			{/each}
		</div>
		{#if tile.kind === 'one'}
			<div class="grid grid-cols-2 items-start border-t border-ruled-line">
				{#if tile.number}
					<button
						type="button"
						class="flex min-h-touch items-center justify-center gap-xs px-xs text-label text-brass-ink disabled:opacity-60 {FOCUS_RING}"
						aria-label="Remove tag {tile.number} from tile {position}"
						disabled={reading}
						onclick={() => shelfCapture.removeTag(tile.id)}
					>
						<X size={14} aria-hidden="true" /> Tag
					</button>
				{:else}
					<TilePrintTag tileId={tile.id} />
				{/if}
				<button
					type="button"
					class="flex min-h-touch items-center justify-center gap-xs text-label text-brass-ink disabled:text-ink-pencil {FOCUS_RING}"
					disabled={full}
					aria-label="Add photo to tile {position}"
					onclick={ontake}
				>
					<Plus size={14} aria-hidden="true" /> photo
				</button>
			</div>
		{/if}
	{:else if !tile.analysed}
		<button
			type="button"
			class="flex min-h-touch w-full items-center justify-center border-t border-ruled-line text-label text-brass-ink {FOCUS_RING}"
			aria-label={takesScans(tile) ? `Send scans to tile ${position}` : `Select tile ${position}`}
			onclick={() => shelfCapture.markTile(tile.id)}
		>
			{takesScans(tile) ? 'Send scans here' : 'Change'}
		</button>
	{/if}
</li>
