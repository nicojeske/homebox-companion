<script lang="ts">
	import type { Snippet } from 'svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA, type PartIcon } from './partStyles';

	/**
	 * A chip (DESIGN.md, Components > Chips): raised oak, 1px Card Edge, 6px corners, 36px tall
	 * (44px touch target), Libre Franklin 700 at 14px. Used for action rows (Move, Lend…, Gone…)
	 * and tag toggles.
	 * - `ai`: the dashed Pencil "fill from photos" chip; give it the lucide Images icon, never sparkles.
	 * - `selected`: a toggled chip, in the brass wash (rendered with aria-pressed).
	 */
	interface Props {
		variant?: 'default' | 'ai';
		/** Toggle state; when set, the chip is a toggle button with aria-pressed. */
		selected?: boolean;
		icon?: PartIcon;
		/** Renders a link instead of a button. */
		href?: string;
		onclick?: () => void;
		disabled?: boolean;
		ariaLabel?: string;
		children: Snippet;
	}

	let {
		variant = 'default',
		selected,
		icon: Icon,
		href,
		onclick,
		disabled = false,
		ariaLabel,
		children,
	}: Props = $props();

	const look = $derived(
		selected
			? 'border-brass-ink bg-brass-wash text-ink font-bold'
			: variant === 'ai'
				? 'border-dashed border-ink-pencil bg-oak-raised text-ink-faded font-medium hover:text-ink'
				: 'border-card-edge bg-oak-raised text-ink font-bold hover:border-ink-pencil'
	);
	const classes = $derived(
		`relative inline-flex min-h-9 items-center gap-[6px] rounded-control border px-gutter font-interface text-section-tab transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${look} ${FOCUS_RING} ${TOUCH_HIT_AREA}`
	);
</script>

{#snippet inner()}
	{#if Icon}<Icon size={15} />{/if}
	{@render children()}
{/snippet}

{#if href}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- callers pass resolved hrefs -->
	<a {href} class={classes} aria-label={ariaLabel}>{@render inner()}</a>
{:else}
	<button
		type="button"
		class={classes}
		{onclick}
		{disabled}
		aria-label={ariaLabel}
		aria-pressed={selected === undefined ? undefined : selected}
	>
		{@render inner()}
	</button>
{/if}
