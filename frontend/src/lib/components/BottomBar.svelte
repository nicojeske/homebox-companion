<script lang="ts">
	import type { Snippet } from 'svelte';
	import { publishClearance, publishHeight } from '$lib/utils/publishHeight';

	/**
	 * The bottom bar of a task screen (DESIGN.md, Bottom bar): holds the screen's main action.
	 * Phone: fixed above the tab bar for the whole length of the page, wherever it is rendered
	 * (not inside a transformed parent), its foot reaching down behind the scan disc. From 1024px:
	 * a card stuck to the foot of the column it is rendered in.
	 *
	 * While it is on screen its real height is `--bottom-bar-height` on the root element, which
	 * the page's bottom padding, the toasts and `scrollIntoView` keep clear of (`app.css`).
	 * From 1024px, where it can sit above the window's foot, toasts go by `--bottom-bar-clear`.
	 * One per screen. `class` lays out the content (`flex gap-md`, `space-y-xs`).
	 */
	let { children, class: className = '' }: { children: Snippet; class?: string } = $props();

	let bar = $state<HTMLElement | null>(null);

	$effect(() => (bar ? publishHeight(bar, '--bottom-bar-height') : undefined));
	$effect(() => (bar ? publishClearance(bar, '--bottom-bar-clear') : undefined));
</script>

<div bind:this={bar} class="bottom-bar">
	<div class="mx-auto w-full max-w-xl px-gutter py-sm lg:max-w-none {className}">
		{@render children()}
	</div>
</div>
