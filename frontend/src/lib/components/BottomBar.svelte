<script module lang="ts">
	/** The bar whose height is published: of two that overlap in a page change, the later one. */
	let publisher: HTMLElement | null = null;
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * The bottom bar of a task screen (DESIGN.md, Bottom bar): holds the screen's main action.
	 * Phone: fixed above the tab bar for the whole length of the page, wherever it is rendered
	 * (not inside a transformed parent), its foot reaching down behind the scan disc. From 1024px:
	 * a card stuck to the foot of the column it is rendered in.
	 *
	 * While it is on screen its real height is `--bottom-bar-height` on the root element, which
	 * the page's bottom padding, the toasts and `scrollIntoView` keep clear of (`app.css`).
	 * One per screen. `class` lays out the content (`flex gap-md`, `space-y-xs`).
	 */
	let { children, class: className = '' }: { children: Snippet; class?: string } = $props();

	const HEIGHT = '--bottom-bar-height';
	let bar = $state<HTMLElement | null>(null);

	$effect(() => {
		const el = bar;
		if (!el) return;
		const root = document.documentElement.style;
		const publish = () => {
			if (publisher === el) root.setProperty(HEIGHT, `${el.offsetHeight}px`);
		};
		publisher = el;
		publish();
		const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
		observer?.observe(el, { box: 'border-box' });
		return () => {
			observer?.disconnect();
			if (publisher !== el) return;
			publisher = null;
			root.removeProperty(HEIGHT);
		};
	});
</script>

<div bind:this={bar} class="bottom-bar">
	<div class="mx-auto w-full max-w-xl px-gutter py-sm lg:max-w-none {className}">
		{@render children()}
	</div>
</div>
