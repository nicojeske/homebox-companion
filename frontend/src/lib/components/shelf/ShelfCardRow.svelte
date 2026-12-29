<script lang="ts">
	import { Check, MapPin, ScanLine, X } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { shelfSession } from '$lib/workflows/shelfSession.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import ItemRow from '$lib/components/items/ItemRow.svelte';
	import { reasonLine, type CardExisting, type CardLookalike } from '$lib/shelf/duplicates';
	import type { CardRow } from '$lib/shelf/review';
	import { splitNumber } from '$lib/shelf/review';
	import TilePhoto from './TilePhoto.svelte';

	/**
	 * One card on Review's list (spec #46): photo and name (or "No name yet", up to three lines
	 * over the row's full width, #213), under it its Tags or description (or its own path with a
	 * pin when it is not on the shelf), the tag number large (or "no tag") and the buttons. The row (open the card form), the scan button (mark the card)
	 * and × (leave it out) work only when a handler is given. Submit all adds a red border and a name field on a card with no name (`onname`), "Adding…"
	 * while it is written, "Couldn't add: reason" after a failure, a check once its item exists,
	 * and "n of m photos didn't upload · Retry" (`onretryphotos`).
	 */
	interface Props {
		row: CardRow;
		onopen?: () => void;
		onleaveout?: () => void;
		/** The name field of a card with no name: typing sets the card's name. */
		onname?: (name: string) => void;
		onretryphotos?: () => void;
		/** Submit all is writing this card now. */
		adding?: boolean;
		retryingPhotos?: boolean;
		/** An earlier card this one looks like (#178): a red border and Same thing / Two of them. */
		lookalike?: CardLookalike | null;
		onsame?: () => void;
		ontwo?: () => void;
		/** An existing item this card looks like (#177): the line with Update this item / It's a different item. */
		existing?: CardExisting | null;
		onthisisit?: () => void;
		onanother?: () => void;
		/** "+n more": opens the list of candidates. */
		onmore?: () => void;
		/** The marked card (#175): a brass outline, a filled scan button, `markNote` under it. */
		marked?: boolean;
		markNote?: string;
		/** Send scans here (the scan button, on every card not yet added). */
		onmark?: () => void;
	}
	let {
		row,
		onopen,
		onleaveout,
		onname,
		onretryphotos,
		adding = false,
		retryingPhotos = false,
		lookalike = null,
		onsame,
		ontwo,
		existing = null,
		onthisisit,
		onanother,
		onmore,
		marked = false,
		markNote = 'Next scan goes here',
		onmark,
	}: Props = $props();

	/** Submit all is writing it, or has: nothing on it can change any more. */
	const fixed = $derived(adding || row.added);
	const red = $derived(
		!row.added &&
			(row.blockers.length > 0 || row.error !== null || lookalike !== null || existing !== null)
	);
	/** What was typed in the name field: it stays up while typing, though the name clears the blocker. */
	let typed = $state('');
	const nameless = $derived(row.blockers.includes('noName'));
	const showName = $derived(!fixed && !!onname && (nameless || typed !== ''));

	const number = $derived(row.number ? splitNumber(row.number) : null);
	/** Room under the name for the two 44px buttons that lie over the row's foot. */
	const buttons = $derived(!fixed && onmark && onleaveout ? 'pr-24' : 'pr-0');
</script>

{#snippet content()}
	<span class="size-14 shrink-0 overflow-hidden rounded-tag bg-oak-raised">
		{#if row.photoId}
			{@const photoId = row.photoId}
			{#key photoId}
				<TilePhoto load={() => shelfSession.photoBlob(photoId)} box={row.photoBox} />
			{/key}
		{/if}
	</span>
	<span class="min-w-0 flex-1">
		<span
			class="line-clamp-3 break-words {row.name
				? 'font-record text-typed-entry text-ink'
				: 'text-body italic text-ink-faded'}">{row.name ?? 'No name yet'}</span
		>
		<!-- The row the buttons sit on (bottom right), so the name above has the full width. -->
		<span class="flex min-h-touch items-end gap-sm {buttons}">
			<span class="min-w-0 flex-1">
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
		</span>
	</span>
{/snippet}

<li
	data-look={row.id}
	class="rounded-card bg-card-stock data-[flagged]:ring-2 data-[flagged]:ring-late-red {red
		? 'border border-late-red'
		: marked
			? 'border-2 border-brass-ink'
			: 'border border-card-edge'}"
	data-lookalike={lookalike ? lookalike.cardId : undefined}
	aria-busy={adding}
>
	<div class="relative">
		{#if onopen && !fixed}
			<button
				type="button"
				class="flex w-full items-start gap-md p-sm text-left {FOCUS_RING}"
				aria-label="Edit card {row.position}"
				onclick={onopen}
			>
				{@render content()}
			</button>
		{:else}
			<div class="flex items-start gap-md p-sm">{@render content()}</div>
		{/if}
		<div class="absolute bottom-sm right-0 flex">
			{#if onmark && !fixed}
				<button
					type="button"
					class="flex min-h-touch min-w-touch items-center justify-center rounded-control {FOCUS_RING} {marked
						? 'bg-brass-fill text-on-brass'
						: 'text-brass-ink'}"
					aria-label="Send scans to card {row.position}"
					aria-pressed={marked}
					onclick={onmark}
				>
					<ScanLine size={18} aria-hidden="true" />
				</button>
			{/if}
			{#if onleaveout && !fixed}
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
	</div>
	{#if row.moveFrom && row.number}
		<p class="border-t border-ruled-line px-sm py-xs text-caption text-ink-faded">
			{row.number} · moves from {row.moveFrom} on Submit all
		</p>
	{/if}
	{#if marked && !fixed}
		<p class="border-t border-ruled-line px-sm py-xs text-caption text-brass-ink">
			{markNote}
		</p>
	{/if}
	{#if showName}
		<div class="border-t border-ruled-line px-sm py-xs">
			<input
				type="text"
				class="min-h-touch w-full rounded-control border bg-oak {nameless
					? 'border-late-red'
					: 'border-card-edge'} px-sm text-body text-ink placeholder:text-ink-pencil {FOCUS_RING}"
				aria-label="Name for card {row.position}"
				placeholder={row.placeholder}
				bind:value={typed}
				oninput={() => onname?.(typed)}
			/>
		</div>
	{/if}
	{#if adding || row.added || row.error || row.photoIssue}
		<div
			class="flex flex-wrap items-center gap-x-md gap-y-xs border-t border-ruled-line px-sm py-xs text-caption"
		>
			{#if adding}
				<span class="text-ink-faded" role="status">Adding…</span>
			{:else if row.error}
				<span class="text-late-red" role="alert">Couldn't add: {row.error}</span>
			{:else if row.added}
				<span class="flex items-center gap-xs text-ink-faded">
					<Check size={14} aria-hidden="true" />Added
				</span>
			{/if}
			{#if row.photoIssue && !adding}
				<span class="text-late-red">{row.photoIssue}</span>
				{#if onretryphotos}
					<Button variant="text" size="sm" loading={retryingPhotos} onclick={onretryphotos}
						>Retry</Button
					>
				{/if}
			{/if}
		</div>
	{/if}
	{#if existing}
		<div
			class="space-y-sm border-t border-late-red p-sm"
			role="group"
			aria-label="Likely duplicate of an existing item"
		>
			<p class="text-label text-late-red">
				Likely duplicate of <span class="font-semibold">{existing.candidate.name}</span>
				· {reasonLine(existing.candidate.reasons)}
			</p>
			<DrawerList ariaLabel={existing.candidate.name}>
				<ItemRow item={existing.candidate} />
			</DrawerList>
			<div class="flex flex-wrap items-center gap-sm">
				<Button variant="line" size="sm" onclick={onthisisit}>Update this item</Button>
				<Button variant="line" size="sm" onclick={onanother}>It's a different item</Button>
				{#if existing.more > 0}
					<Button variant="text" size="sm" onclick={onmore}>+{existing.more} more</Button>
				{/if}
			</div>
		</div>
	{/if}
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
