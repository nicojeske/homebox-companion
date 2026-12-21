<script lang="ts">
	import ItemPhoto from './ItemPhoto.svelte';
	import { isAutoCallNumber } from './callNumber';
	import { FOCUS_RING, type PartIcon } from './partStyles';

	/**
	 * One entry in a DrawerList (DESIGN.md, Components > Drawer list), in order: the 42px photo
	 * (stand-in tile when there is none), the typed name (Courier Prime 700, 15px, at most two
	 * lines) with a quantity pill above 1, a one-line Label sub-line (the path) that truncates, and
	 * the call number on the right. With `href` or `onclick` the whole row is a link or button;
	 * `selected` gives it the brass wash.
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
		aria-current={selected && tag === 'a' ? 'true' : undefined}
		class="flex w-full items-center gap-md px-md py-[10px] text-left {selected
			? 'bg-brass-wash'
			: ''} {tag === 'div' ? '' : `transition-colors hover:bg-oak-raised/60 ${FOCUS_RING}`}"
	>
		<ItemPhoto src={photo} alt="" size="entry" icon={photoIcon} />
		<span class="min-w-0 flex-1">
			<span class="line-clamp-2 font-record text-typed-entry text-ink">
				{name}{#if quantity && quantity > 1}<span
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
					{#if sub}<span class="min-w-0 truncate">{sub}</span>{/if}
				</span>
			{/if}
		</span>
		{#if callNumber}
			<span
				class="shrink-0 font-record text-call-number {isAutoCallNumber(callNumber)
					? 'font-normal text-ink-pencil'
					: 'text-ink'}">{callNumber}</span
			>
		{/if}
	</svelte:element>
</li>
