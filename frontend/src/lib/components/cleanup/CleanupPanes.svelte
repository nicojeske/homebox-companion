<script lang="ts">
	/**
	 * Cleanup's panes (DESIGN.md, Desk layout > Cleanup), as `lib/cleanup/layout.ts` sets them:
	 * pushed screens below 1024px (the one the route is on), list | fix from 1024px with the kinds
	 * as a select in the list, and three panes from 1280px: kinds 240px | list 340-400px | fix.
	 * Later tickets (one at a time, desk kinds, room walk) fill the same snippets: `home` is what
	 * the list pane shows while no kind is open.
	 */
	import type { Snippet } from 'svelte';
	import { cleanupLayout, type CleanupScreen } from '$lib/cleanup/layout';
	import { SPLIT_LAYOUT_QUERY } from '$lib/components/panes/listDetail';
	import { device } from '$lib/stores/device.svelte';
	import { useFullWidth } from '$lib/stores/shell.svelte';

	interface Props {
		/** The screen the route is on (the phone shows only this one). */
		screen: CleanupScreen;
		/** The kinds drawers (three panes); also what `home` draws on the phone. */
		kinds: Snippet;
		/** Home's content: the headline, the kinds (phone and two panes), the dismissed list. */
		home: Snippet<[{ withKinds: boolean }]>;
		/** A kind's list; `select` is true when the kinds pane has collapsed into a select above it. */
		list: Snippet<[{ select: boolean }]>;
		fix: Snippet;
		/** What the fix pane says while nothing is open. */
		fixPlaceholder?: string;
	}

	let {
		screen,
		kinds,
		home,
		list,
		fix,
		fixPlaceholder = 'Open an item to fix it here.',
	}: Props = $props();

	// The 1280px switch, tracked like ListDetail does.
	let splitWidth = $state(false);
	$effect(() => {
		if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
		const mql = window.matchMedia(SPLIT_LAYOUT_QUERY);
		const update = () => (splitWidth = mql.matches);
		update();
		mql.addEventListener('change', update);
		return () => mql.removeEventListener('change', update);
	});

	const layout = $derived(cleanupLayout({ wide: device.isWide, split: splitWidth }));

	// Side by side the panes take the whole content area of the desk shell.
	$effect(() => (layout === 'single' ? undefined : useFullWidth()));

	const PANE = 'min-w-0 self-start';
</script>

{#if layout === 'single'}
	{#if screen === 'home'}
		{@render home({ withKinds: true })}
	{:else if screen === 'list'}
		{@render list({ select: false })}
	{:else}
		{@render fix()}
	{/if}
{:else}
	<div
		data-pane-mode={layout}
		class="grid gap-section {layout === 'split'
			? 'grid-cols-cleanup-three'
			: 'grid-cols-cleanup-two'}"
	>
		{#if layout === 'split'}
			<nav aria-label="Kinds" class="{PANE} sticky top-0">{@render kinds()}</nav>
		{/if}
		<div class="{PANE} border-r border-card-edge pr-section">
			{#if screen === 'home'}
				{@render home({ withKinds: layout === 'stack' })}
			{:else}
				{@render list({ select: layout === 'stack' })}
			{/if}
		</div>
		<section aria-label="Fix" class="{PANE} max-w-detail-pane">
			{#if screen === 'fix'}
				{@render fix()}
			{:else}
				<p class="pt-sm font-interface text-label text-ink-faded">{fixPlaceholder}</p>
			{/if}
		</section>
	</div>
{/if}
