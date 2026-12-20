<script lang="ts">
	import type { Snippet } from 'svelte';
	import { FOCUS_RING } from './partStyles';

	interface Props {
		variant?: 'default' | 'elevated' | 'interactive' | 'selected';
		padding?: 'none' | 'sm' | 'md' | 'lg';
		onclick?: () => void;
		children: Snippet;
	}

	let { variant = 'default', padding = 'md', onclick, children }: Props = $props();

	// A plain card-stock surface (DESIGN.md: flat stock, 1px Card Edge, 4px corners). Only
	// `elevated` gets the card lift, for cards that stand as objects.
	const variantClasses = {
		default: 'bg-card-stock border-card-edge',
		elevated: 'bg-card-stock border-card-edge shadow-card-lift',
		interactive: `bg-card-stock border-card-edge cursor-pointer hover:border-ink-pencil ${FOCUS_RING}`,
		selected: 'bg-brass-wash border-brass-ink',
	};

	const paddingClasses = {
		none: 'p-0',
		sm: 'p-sm',
		md: 'p-gutter',
		lg: 'p-section',
	};

	/**
	 * Handle keyboard events for interactive cards.
	 * Triggers onclick on Enter or Space key press for accessibility compliance.
	 */
	function handleKeydown(e: KeyboardEvent) {
		if (onclick && (e.key === 'Enter' || e.key === ' ')) {
			e.preventDefault();
			onclick();
		}
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	class="rounded-card border font-interface text-ink transition-colors duration-150 {variantClasses[
		variant
	]} {paddingClasses[padding]}"
	{onclick}
	onkeydown={onclick ? handleKeydown : undefined}
	role={onclick ? 'button' : undefined}
	tabindex={onclick ? 0 : undefined}
>
	{@render children()}
</div>
