<script lang="ts">
	import { ChevronRight, MapPin, X } from 'lucide-svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import Button from '$lib/components/Button.svelte';
	import { reasonLine, type CardLookalike } from '$lib/shelf/duplicates';
	import type { CardRow } from '$lib/shelf/review';
	import { splitNumber } from '$lib/shelf/review';
	import TilePhoto from './TilePhoto.svelte';

	/**
	 * One card on Review's list (spec #46): photo, name (or "No name yet"), its Tags or
	 * description (or its own path with a pin when it is not on the shelf), the tag number large
	 * on the right (or "no tag"). Opening the card form and leaving the card out are later
	 * tickets' (#172, #173): the chevron and × show only when a handler is given.
	 */
	interface Props {
		row: CardRow;
		onopen?: () => void;
		onleaveout?: () => void;
		/** An earlier card this one looks like (#178): a red border and Same thing / Two of them. */
		lookalike?: CardLookalike | null;
		onsame?: () => void;
		ontwo?: () => void;
	}
	let { row, onopen, onleaveout, lookalike = null, onsame, ontwo }: Props = $props();

	const number = $derived(row.number ? splitNumber(row.number) : null);
</script>

{#snippet content()}
	<span class="size-14 shrink-0 overflow-hidden rounded-tag bg-oak-raised">
		{#if row.photoId}
			{@const photoId = row.photoId}
			{#key photoId}
				<TilePhoto load={() => shelfSession.photoBlob(photoId)} />
			{/key}
		{/if}
	</span>
	<span class="min-w-0 flex-1">
		<span
			class="block truncate text-body {row.name
				? 'font-semibold text-ink'
				: 'italic text-ink-faded'}">{row.name ?? 'No name yet'}</span
		>
		{#if row.pin}
			<span class="flex items-center gap-xs text-caption text-ink-faded">
				<MapPin size={12} class="shrink-0" aria-hidden="true" />
				<span class="truncate">{row.pin}</span>
			</span>
		{:else if row.sub}
			<span class="block truncate text-caption text-ink-faded">{row.sub}</span>
		{/if}
	</span>
	<span class="shrink-0 text-right font-record">
		{#if number}
			{#if number.head}<span class="block text-caption text-ink-faded">{number.head}</span>{/if}
			<span class="block text-call-number-lg text-ink underline">{number.tail}</span>
		{:else}
			<span class="text-caption text-ink-pencil">no tag</span>
		{/if}
	</span>
{/snippet}

<li
	class="rounded-card border bg-card-stock {lookalike ? 'border-late-red' : 'border-card-edge'}"
	data-lookalike={lookalike ? lookalike.cardId : undefined}
>
	<div class="flex items-stretch">
		{#if onopen}
			<button
				type="button"
				class="flex min-w-0 flex-1 items-center gap-md p-sm text-left {FOCUS_RING} {TOUCH_HIT_AREA}"
				aria-label="Edit card {row.position}"
				onclick={onopen}
			>
				{@render content()}
				<ChevronRight size={16} class="shrink-0 text-ink-pencil" aria-hidden="true" />
			</button>
		{:else}
			<div class="flex min-w-0 flex-1 items-center gap-md p-sm">{@render content()}</div>
		{/if}
		{#if onleaveout}
			<button
				type="button"
				class="flex min-h-touch min-w-touch items-center justify-center text-ink-faded {FOCUS_RING}"
				aria-label="Leave out card {row.position}"
				onclick={onleaveout}
			>
				<X size={18} aria-hidden="true" />
			</button>
		{/if}
	</div>
	{#if lookalike}
		<div
			class="space-y-sm border-t border-late-red p-sm"
			role="group"
			aria-label="Looks like another card"
		>
			<p class="text-label text-late-red">
				Looks like card {lookalike.position}
				{#if lookalike.name}· <span class="font-semibold">{lookalike.name}</span>{/if}
				· {reasonLine(lookalike.reasons)}
			</p>
			<div class="flex flex-wrap gap-sm">
				<Button variant="line" size="sm" onclick={onsame}>Same thing</Button>
				<Button variant="line" size="sm" onclick={ontwo}>Two of them</Button>
			</div>
		</div>
	{/if}
</li>
