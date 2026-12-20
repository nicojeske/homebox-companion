<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { PartIcon } from './partStyles';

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

	// The look lives in app.css (.label-chip*), shared with plain chip buttons.
	const classes = $derived(
		selected ? 'label-chip-selected' : variant === 'ai' ? 'label-chip-ai' : 'label-chip'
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
