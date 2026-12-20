<script lang="ts">
	import type { Snippet } from 'svelte';
	import { FOCUS_RING } from './partStyles';

	/**
	 * The index card shell (DESIGN.md, Components > Index card): card stock, 1px Card Edge, 4px
	 * corners and the card lift. The head line (a title, or your own `head` snippet, with `aside`
	 * on the right) sits above a 1.5px red rule inset by the card padding. Full cards get the rod
	 * notch (`rod`). With `href` or `onclick` the whole card is a link or button.
	 */
	interface Props {
		/** Head line title (Libre Franklin 700, 14px). Ignored when `head` is given. */
		title?: string;
		/** Custom head line content (e.g. a call number). */
		head?: Snippet;
		/** Right side of the head line: a kind, or a mini stamp. */
		aside?: Snippet;
		/** The 18x9px rod notch at the bottom centre. Only full cards (item card, pulled card). */
		rod?: boolean;
		/** The card lift shadow; on by default for cards that stand as objects. */
		lift?: boolean;
		href?: string;
		onclick?: () => void;
		ariaLabel?: string;
		children?: Snippet;
	}

	let {
		title,
		head,
		aside,
		rod = false,
		lift = true,
		href,
		onclick,
		ariaLabel,
		children,
	}: Props = $props();

	const tag = $derived(href ? 'a' : onclick ? 'button' : 'article');
	const interactive = $derived(!!(href || onclick));
</script>

<svelte:element
	this={tag}
	href={href || undefined}
	type={tag === 'button' ? 'button' : undefined}
	{onclick}
	role={tag === 'button' ? 'button' : tag === 'a' ? 'link' : undefined}
	aria-label={ariaLabel}
	class="relative flex w-full flex-col items-stretch gap-xs rounded-card border border-card-edge bg-card-stock px-gutter pt-[10px] text-left font-interface text-body text-ink {rod
		? 'pb-[30px]'
		: 'pb-gutter'} {lift ? 'shadow-card-lift' : ''} {interactive
		? `transition-colors hover:border-ink-pencil ${FOCUS_RING}`
		: ''}"
>
	{#if head || title || aside}
		<div
			class="flex min-h-[28px] items-baseline justify-between gap-[10px] border-b-[1.5px] border-red-rule pb-[6px]"
		>
			{#if head}
				{@render head()}
			{:else if title}
				<span class="text-section-tab font-bold">{title}</span>
			{/if}
			{@render aside?.()}
		</div>
	{/if}
	{@render children?.()}
	{#if rod}
		<span
			class="absolute -bottom-px left-1/2 -ml-[9px] h-[9px] w-[18px] rounded-t-full border border-b-0 border-card-edge bg-oak"
			aria-hidden="true"
		></span>
	{/if}
</svelte:element>
