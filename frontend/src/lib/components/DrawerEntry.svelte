<script lang="ts" module>
	/** A selection check (spec #44): `round` is the phone's select mode (the row toggles), `box` the desk's checkbox column. */
	export interface EntryCheck {
		kind: 'round' | 'box';
		ticked: boolean;
		/** The desk checkbox was clicked; `shift` asks for the range. (`round`: the row's `onclick` toggles.) */
		ontoggle: (shift: boolean) => void;
	}
</script>

<script lang="ts">
	import { Check } from 'lucide-svelte';
	import { longpress } from '$lib/actions/longpress';
	import { tick, type Snippet } from 'svelte';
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
		/**
		 * The sub-line's segments as links (a path of locations). The entry's own link or button
		 * then covers the row from behind the name, so no link nests inside another.
		 */
		subLinks?: { name: string; href: string }[];
		/** A third line under the sub-line, e.g. a search's match line. */
		detail?: Snippet;
		/** The selection check: a round one inside the row (phone select mode) or a checkbox beside it (desk). */
		check?: EntryCheck;
		/** Press and hold (the phone's way into select mode); the click that ends the press is swallowed. */
		onlongpress?: () => void;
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
		subLinks,
		detail,
		check,
		onlongpress,
	}: Props = $props();

	/** A long press just fired: the click that ends it is not a tap. */
	let held = false;
	function swallowHeldClick(e: Event): void {
		if (!held) return;
		held = false;
		e.preventDefault();
		e.stopPropagation();
	}
	function pressedAndHeld(): void {
		held = true;
		// No click may follow (the finger slid off): do not eat the next, real tap.
		setTimeout(() => (held = false), 600);
		onlongpress?.();
	}

	const tag = $derived(href ? 'a' : onclick ? 'button' : 'div');
	/** Path links need the row split: a div holds the content, the name carries the entry's link. */
	const split = $derived(!!subLinks && subLinks.length > 0 && tag !== 'div');
	const rowClass = $derived(
		`flex w-full items-center gap-md px-md py-[10px] text-left ${selected || check?.ticked ? 'bg-brass-wash' : ''} ${
			tag === 'div' ? '' : `transition-colors hover:bg-oak-raised/60 ${split ? '' : FOCUS_RING}`
		}`
	);
</script>

{#snippet nameText()}
	<span class={struck ? 'text-ink-faded line-through decoration-withdrawn-grey' : ''}>{name}</span>
{/snippet}

{#snippet segments()}
	{#each subLinks ?? [] as seg, i (i)}
		{#if i > 0}<span aria-hidden="true"> › </span>{/if}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- the caller resolves href -->
		<a
			href={seg.href}
			class="relative z-10 rounded-tag underline-offset-2 hover:text-ink hover:underline {FOCUS_RING}"
			>{seg.name}</a
		>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{/each}
{/snippet}

<li class="-mx-md {check?.kind === 'box' ? 'flex items-center' : ''}">
	{#if check?.kind === 'box'}
		<!-- A real checkbox beside the row, so no control nests in the link or button. -->
		<input
			type="checkbox"
			checked={check.ticked}
			aria-label="Select {name}"
			class="mx-md h-4 w-4 shrink-0 cursor-pointer accent-brass-fill {FOCUS_RING}"
			onclick={(e) => {
				const box = e.currentTarget;
				check.ontoggle(e.shiftKey);
				// A range keeps a ticked box ticked: show what the selection says, not the click.
				void tick().then(() => (box.checked = check.ticked));
			}}
		/>
	{/if}
	<svelte:element
		this={split ? 'div' : tag}
		href={!split ? href || undefined : undefined}
		type={!split && tag === 'button' ? 'button' : undefined}
		onclick={split ? undefined : onclick}
		onclickcapture={swallowHeldClick}
		use:longpress={{ onLongPress: pressedAndHeld, disabled: !onlongpress }}
		role={!split && tag === 'button' ? 'button' : !split && tag === 'a' ? 'link' : undefined}
		aria-current={!split && selected && tag !== 'div' ? 'true' : undefined}
		aria-pressed={check?.kind === 'round' && tag === 'button' ? check.ticked : undefined}
		class="{rowClass} {split ? 'relative' : ''} {check?.kind === 'box' ? 'min-w-0 flex-1' : ''}"
	>
		{#if check?.kind === 'round'}
			<span
				data-check="round"
				aria-hidden="true"
				class="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-round border-[1.5px] {check.ticked
					? 'border-brass-fill bg-brass-fill text-on-brass'
					: 'border-card-edge'}"
			>
				{#if check.ticked}<Check size={14} strokeWidth={3} />{/if}
			</span>
		{/if}
		<ItemPhoto src={photo} alt="" size="entry" icon={photoIcon} />
		<span class="min-w-0 flex-1">
			<span class="line-clamp-2 font-record text-typed-entry text-ink">
				{#if split}
					<!-- The stretched pseudo-element makes the whole row the target, behind the path links. -->
					<svelte:element
						this={tag}
						href={href || undefined}
						type={tag === 'button' ? 'button' : undefined}
						{onclick}
						aria-current={selected ? 'true' : undefined}
						class="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brass-ink"
						>{@render nameText()}</svelte:element
					>
				{:else}
					{@render nameText()}
				{/if}{#if quantity && quantity > 1}<span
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
							><bdi dir="ltr"
								>{#if split}{@render segments()}{:else}{sub}{/if}</bdi
							></span
						>
					{:else if sub}<span class="min-w-0 truncate"
							>{#if split}{@render segments()}{:else}{sub}{/if}</span
						>{/if}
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
