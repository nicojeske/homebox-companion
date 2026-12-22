<script lang="ts">
	import type { Snippet } from 'svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from './partStyles';

	/**
	 * Buttons in the night drawer look (DESIGN.md, Components > Buttons): brass and blunt.
	 * - primary: brass fill, 52px (sm: the 36px header size)
	 * - line: 1.5px brass outline, 38px (sm: 34px), for a secondary action next to a sentence
	 * - text: brass text, no outline, 40px, for quiet actions
	 * - danger: Late Red text, no fill, 44px, alone at the foot of a page
	 * `secondary`, `ghost` and `warning` are the old names, kept so existing screens work:
	 * they draw as line, text and primary.
	 * `loading` shows a spinner in place of the button's own icon and disables it.
	 */
	interface Props {
		variant?: 'primary' | 'line' | 'text' | 'danger' | 'secondary' | 'ghost' | 'warning';
		size?: 'sm' | 'md' | 'lg';
		disabled?: boolean;
		loading?: boolean;
		full?: boolean;
		type?: 'button' | 'submit' | 'reset';
		onclick?: () => void;
		children: Snippet;
	}

	let {
		variant = 'primary',
		size = 'md',
		disabled = false,
		loading = false,
		full = false,
		type = 'button',
		onclick,
		children,
	}: Props = $props();

	// Track touch state to prevent double-firing (touchend + synthetic click)
	let touchFired = $state(false);

	/**
	 * Handle touch events for iOS Safari keyboard dismissal edge case.
	 *
	 * iOS Safari swallows the first click event after dismissing the virtual keyboard,
	 * but touchend still fires reliably. This handler ensures buttons respond to taps
	 * even when iOS would otherwise swallow the click.
	 *
	 * See: https://github.com/Duelion/homebox-companion/issues/72
	 */
	function handleTouchEnd(e: TouchEvent) {
		if (disabled || loading) return;

		// Mark that touch fired so we don't double-fire on synthetic click
		touchFired = true;

		// Call onclick handler if provided (matches native behavior order)
		onclick?.();

		// Handle form button types explicitly since we're preventing the synthetic click
		const button = e.currentTarget as HTMLButtonElement;
		if (type === 'submit' && button.form) {
			button.form.requestSubmit(button);
		} else if (type === 'reset' && button.form) {
			button.form.reset();
		}

		// Prevent the synthetic click event that would otherwise fire after touchend
		e.preventDefault();

		// Reset flag after the synthetic click would have fired
		// 300ms matches iOS's legacy click delay (though modern iOS with
		// touch-action:manipulation is faster, we keep this for safety)
		setTimeout(() => {
			touchFired = false;
		}, 300);
	}

	/**
	 * Handle click events for desktop, keyboard (Enter/Space), and assistive technology.
	 * On touch devices, this may fire as a synthetic click after touchend - we use
	 * touchFired flag to prevent double-firing in that case.
	 */
	function handleClick() {
		if (disabled || loading) return;

		// Prevent double-fire if touch already triggered this action
		if (touchFired) return;

		onclick?.();
		// Note: for submit/reset buttons, native form behavior handles submission
	}

	type Look = 'primary' | 'line' | 'text' | 'danger';
	const LOOK: Record<NonNullable<Props['variant']>, Look> = {
		primary: 'primary',
		warning: 'primary',
		line: 'line',
		secondary: 'line',
		text: 'text',
		ghost: 'text',
		danger: 'danger',
	};
	const look = $derived(LOOK[variant]);
	const small = $derived(size === 'sm');

	const lookClasses = $derived(
		{
			primary: small
				? `min-h-9 px-md text-section-tab bg-brass-fill text-on-brass hover:bg-brass-fill/90 ${TOUCH_HIT_AREA}`
				: 'min-h-button-primary px-[22px] text-button-label bg-brass-fill text-on-brass hover:bg-brass-fill/90',
			line: small
				? `min-h-[34px] px-[10px] text-label font-bold border-[1.5px] border-brass-ink text-brass-ink hover:bg-brass-ink/10 ${TOUCH_HIT_AREA}`
				: `min-h-[38px] px-md text-section-tab font-bold border-[1.5px] border-brass-ink text-brass-ink hover:bg-brass-ink/10 ${TOUCH_HIT_AREA}`,
			text: `min-h-10 px-xs text-section-tab font-semibold text-brass-ink hover:bg-brass-ink/10 ${TOUCH_HIT_AREA}`,
			danger: 'min-h-touch px-sm text-body font-bold text-late-red hover:bg-late-red/10',
		}[look]
	);
</script>

<button
	{type}
	onclick={handleClick}
	ontouchend={handleTouchEnd}
	disabled={disabled || loading}
	class="relative inline-flex items-center justify-center gap-[6px] rounded-control font-interface transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 {FOCUS_RING} {lookClasses} {loading
		? '[&_svg]:hidden'
		: ''}"
	class:w-full={full}
>
	{#if loading}
		<span
			class="h-4 w-4 shrink-0 animate-spin rounded-round border-2 border-current border-t-transparent"
			aria-hidden="true"
		></span>
	{/if}
	{@render children()}
</button>
