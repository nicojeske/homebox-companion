<script lang="ts">
	import type { Snippet } from 'svelte';
	import ItemPhoto from './ItemPhoto.svelte';
	import Stamp from './Stamp.svelte';
	import { isAutoCallNumber } from './callNumber';
	import { FOCUS_RING, type PartIcon } from './partStyles';

	/**
	 * One entry in a DrawerList (DESIGN.md, Components > Drawer list), in order: the 42px photo
	 * (stand-in tile when there is none), the typed name (Courier Prime 700, 15px, at most two
	 * lines) with a quantity pill above 1, a one-line Label sub-line (the path) that truncates, and
	 * the call number on the right. With `href` or `onclick` the whole row is a link or button;
	 * `selected` gives it the brass wash and marks a link or button as the current entry
	 * (`aria-current`: the row open in a detail pane).
	 *
	 * For item lists (`items/ItemRow.svelte` sets these): a mini `stamp` under the call number when
	 * the item is away from home, `struck` for a gone item's name (Withdrawn Grey), `subFromLeft`
	 * to cut a long path at its start ("…Shelf A › Box 3"), and a third line (`detail`).
	 */
	interface Props {
		name: string;
		/** The path or another one-line sub-line. */
		sub?: string;
		callNumber?: string | null;
		/** Shown as a pill when above 1. */
		quantity?: number;
		/** A short mark after the sub-line's start, e.g. "not tagged" (the item picker). */
		mark?: string | null;
		photo?: string | null;
		photoIcon?: PartIcon;
		href?: string;
		onclick?: () => void;
		selected?: boolean;
		/** The mini stamp of an item away from home (Lent, Due today, Overdue, Gone). */
		stamp?: { status: 'due' | 'overdue' | 'withdrawn'; label: string } | null;
		/** Strike the name through, as on a withdrawn card. */
		struck?: boolean;
		/** Truncate the sub-line at its start, keeping its end (the item's own place) in view. */
		subFromLeft?: boolean;
		/** A third line under the sub-line, e.g. a search's match line. */
		detail?: Snippet;
	}

	let {
		name,
		sub,
		callNumber,
		quantity,
		mark,
		photo,
		photoIcon,
		href,
		onclick,
		selected = false,
		stamp = null,
		struck = false,
		subFromLeft = false,
		detail,
	}: Props = $props();

	const tag = $derived(href ? 'a' : onclick ? 'button' : 'div');
</script>

<li class="-mx-md">
	<svelte:element
		this={tag}
		href={href || undefined}
		type={tag === 'button' ? 'button' : undefined}
		{onclick}
		role={tag === 'button' ? 'button' : tag === 'a' ? 'link' : undefined}
		aria-current={selected && tag !== 'div' ? 'true' : undefined}
		class="flex w-full items-center gap-md px-md py-[10px] text-left {selected
			? 'bg-brass-wash'
			: ''} {tag === 'div' ? '' : `transition-colors hover:bg-oak-raised/60 ${FOCUS_RING}`}"
	>
		<ItemPhoto src={photo} alt="" size="entry" icon={photoIcon} />
		<span class="min-w-0 flex-1">
			<span class="line-clamp-2 font-record text-typed-entry text-ink">
				<span class={struck ? 'text-ink-faded line-through decoration-withdrawn-grey' : ''}
					>{name}</span
				>{#if quantity && quantity > 1}<span
						class="ml-sm rounded-tag bg-ink-faded px-[6px] py-px align-[2px] font-interface text-caption font-bold text-oak"
						>{quantity} pcs</span
					>{/if}
			</span>
			{#if sub || mark}
				<!-- The mark sits outside the truncated text, so its outline is never clipped. -->
				<span class="flex min-w-0 items-center gap-sm text-label text-ink-faded">
					{#if mark}<span
							class="shrink-0 rounded-tag border border-ink-pencil px-sm py-px text-caption font-bold leading-snug text-ink-faded"
							>{mark}</span
						>{/if}
					{#if sub && subFromLeft}
						<!-- rtl puts the ellipsis at the start; bdi keeps the path reading left to right. -->
						<span class="min-w-0 truncate text-left" dir="rtl" title={sub}
							><bdi dir="ltr">{sub}</bdi></span
						>
					{:else if sub}<span class="min-w-0 truncate">{sub}</span>{/if}
				</span>
			{/if}
			{@render detail?.()}
		</span>
		{#if callNumber || stamp}
			<span class="flex shrink-0 flex-col items-end gap-xs">
				{#if callNumber}
					<span
						class="font-record text-call-number {isAutoCallNumber(callNumber)
							? 'font-normal text-ink-pencil'
							: 'text-ink'}">{callNumber}</span
					>
				{/if}
				{#if stamp}<Stamp status={stamp.status} label={stamp.label} mini />{/if}
			</span>
		{/if}
	</svelte:element>
</li>
