<script lang="ts" module>
	/** What the list snippet gets: open a row in place (none below 1024px: rows link) and the open row. */
	export interface ListArgs {
		onopen?: (id: string) => void;
		openId: string | null;
	}
</script>

<script lang="ts">
	/**
	 * List and detail (DESIGN.md, Cabinet panes; spec #41, Desktop panes): Search, and Lent out and
	 * Gone (Search with the State filter set), around the list they show.
	 *
	 * - Below 1024px the list only: rows link to the item page (Search's phone behaviour).
	 * - 1024 to 1280px: opening a row puts its detail in the list's place, with Back to return to
	 *   the list where it was.
	 * - From 1280px: the list pane (380–460px) and the detail pane (up to 620px) side by side; the
	 *   detail pane stays put and scrolls on its own while the list scrolls with the page.
	 * - Keys (from 1024px): Up / Down open the result before / after, Enter opens the item page,
	 *   Esc closes the detail or, with none open, clears the field (`onclear`), `/` focuses the field.
	 *
	 * `ids` are the list's rows in order; `key` names the filter state the list shows (a new one
	 * starts the list at its top). The list snippet renders the rows with `onopen` / `openId`.
	 */
	import { tick, type Snippet } from 'svelte';
	import { ArrowUpRight, ChevronLeft, X } from 'lucide-svelte';
	import { goto } from '$app/navigation';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { focusSearch, isTypingTarget } from '$lib/navigation/shortcuts';
	import { device } from '$lib/stores/device.svelte';
	import { useFullWidth } from '$lib/stores/shell.svelte';
	import { paneKeyAction, paneMode, SPLIT_LAYOUT_QUERY, type PaneKey } from './listDetail';

	interface Props {
		/** The list's rows, in order (Up / Down walk them). */
		ids: readonly string[];
		/** The row open in the detail; null when none is. */
		openId?: string | null;
		/** The filter state the list shows (e.g. Search's query and filters). */
		key: string;
		/** The list's window scroll when the detail took its place (1024–1280px). */
		listScroll?: number;
		/** The item page of a row (Enter, Open item page), with the app's base path. */
		hrefFor: (id: string) => string;
		/** Esc with no detail open. */
		onclear?: () => void;
		/** x on the open row: tick or untick it (the screen's selection). */
		ontoggle?: (id: string) => void;
		/** The control that returns from the detail to the list (1024–1280px). */
		backLabel?: string;
		/**
		 * `narrow` (Search): the list pane is 380–460px and the detail pane is always reserved from
		 * 1280px. `fill` (the location page): the list takes the whole pane until an item is open,
		 * then the detail pane (fixed width) sits beside it and the list takes the rest.
		 */
		listPane?: 'narrow' | 'fill';
		list: Snippet<[ListArgs]>;
		detail: Snippet<[string]>;
	}

	let {
		ids,
		openId = $bindable(null),
		key,
		listScroll = $bindable(0),
		hrefFor,
		onclear,
		ontoggle,
		backLabel = 'Back to results',
		listPane = 'narrow',
		list,
		detail,
	}: Props = $props();

	// The 1280px switch, tracked like `device.isWide`.
	let splitWidth = $state(false);
	$effect(() => {
		if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
		const mql = window.matchMedia(SPLIT_LAYOUT_QUERY);
		const update = () => (splitWidth = mql.matches);
		update();
		mql.addEventListener('change', update);
		return () => mql.removeEventListener('change', update);
	});

	const mode = $derived(paneMode({ wide: device.isWide, split: splitWidth }));
	const detailShown = $derived(mode !== 'single' && openId !== null);
	/** Side by side, with the detail pane taking its column (`fill` has none while nothing is open). */
	const sideBySide = $derived(mode === 'split' && (listPane === 'narrow' || openId !== null));

	// Side by side the panes take the whole content area of the desk shell.
	$effect(() => (mode === 'split' ? useFullWidth() : undefined));

	// A new list (another query or filter) starts at its top.
	let lastKey: string | null = null;
	$effect(() => {
		if (lastKey !== null && key !== lastKey) listScroll = 0;
		lastKey = key;
	});

	let listEl = $state<HTMLElement | null>(null);

	async function open(id: string, { focus = false } = {}): Promise<void> {
		if (mode === 'stack' && openId === null) listScroll = window.scrollY;
		openId = id;
		await tick();
		if (mode === 'stack') {
			window.scrollTo({ top: 0, behavior: 'instant' });
			return;
		}
		// Side by side: keep the open row in view and focused, so Enter opens its page.
		const row = listEl?.querySelector<HTMLElement>('[aria-current="true"]');
		row?.scrollIntoView({ block: 'nearest' });
		if (focus) row?.focus({ preventScroll: true });
	}

	async function close(): Promise<void> {
		const wasStacked = mode === 'stack';
		openId = null;
		if (!wasStacked) return;
		await tick();
		window.scrollTo({ top: listScroll, behavior: 'instant' });
	}

	function targetOf(e: KeyboardEvent): PaneKey['target'] {
		const el = e.target instanceof HTMLElement ? e.target : null;
		if (!el || el === document.body || el === document.documentElement) return 'none';
		if (listEl?.contains(el) && el.closest('[role="search"]')) return 'field';
		if (isTypingTarget(el)) return 'typing';
		if (listEl?.contains(el) && el.getAttribute('aria-current') === 'true') return 'openRow';
		return 'control';
	}

	function onkeydown(e: KeyboardEvent): void {
		if (mode === 'single') return;
		const action = paneKeyAction(
			{
				key: e.key,
				target: targetOf(e),
				modifier: e.ctrlKey || e.metaKey || e.altKey || e.isComposing,
				handled: e.defaultPrevented,
				modal: document.querySelector('[aria-modal="true"]') !== null,
			},
			{ ids, openId, mode }
		);
		if (!action) return;
		e.preventDefault();
		switch (action.kind) {
			case 'open':
				void open(action.id, { focus: true });
				break;
			case 'page':
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- hrefFor resolves
				void goto(hrefFor(action.id));
				break;
			case 'close':
				void close();
				break;
			case 'clear':
				onclear?.();
				break;
			case 'toggle':
				ontoggle?.(action.id);
				break;
			case 'search':
				void close().then(() => focusSearch());
				break;
		}
	}

	// The detail pane stays where it starts (below the top bar) while the list scrolls.
	let panes = $state<HTMLElement | null>(null);
	let paneTop = $state(0);
	$effect(() => {
		if (mode !== 'split' || !panes) return;
		// Measured again on each open: the top bar may have grown (the collection selector).
		void openId;
		const el = panes;
		const measure = () => (paneTop = el.getBoundingClientRect().top + window.scrollY);
		measure();
		window.addEventListener('resize', measure);
		return () => window.removeEventListener('resize', measure);
	});
</script>

<svelte:window {onkeydown} />

{#snippet openPage(id: string)}
	<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefFor resolves -->
	<a
		href={hrefFor(id)}
		class="inline-flex min-h-touch items-center gap-xs rounded-control px-sm font-interface text-section-tab text-brass-ink hover:underline {FOCUS_RING}"
	>
		Open item page
		<ArrowUpRight size={16} />
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
{/snippet}

<div
	bind:this={panes}
	class={sideBySide
		? listPane === 'fill'
			? 'grid grid-cols-list-fill-detail'
			: 'grid grid-cols-list-detail'
		: ''}
	data-pane-mode={mode}
>
	<div
		bind:this={listEl}
		class={sideBySide ? 'min-w-0 border-r border-card-edge pr-section' : ''}
		hidden={mode === 'stack' && openId !== null}
	>
		{@render list({ onopen: mode === 'single' ? undefined : (id) => void open(id), openId })}
	</div>

	{#if sideBySide}
		<section
			aria-label="Open item"
			class="sticky min-w-0 self-start overflow-y-auto overscroll-contain pb-section pl-section"
			style:top="{paneTop}px"
			style:max-height="calc(100dvh - {paneTop}px)"
		>
			{#if openId !== null}
				<div class="flex max-w-detail-pane flex-col gap-md">
					<div class="flex items-center justify-between gap-md">
						{@render openPage(openId)}
						<button
							type="button"
							onclick={() => void close()}
							class="btn-icon-touch text-ink-faded hover:text-ink"
							aria-label="Close"
							title="Close (Esc)"
						>
							<X size={20} />
						</button>
					</div>
					{@render detail(openId)}
				</div>
			{:else}
				<p class="pt-sm font-interface text-label text-ink-faded">
					Click a result, or use ↑ ↓, to see it here.
				</p>
			{/if}
		</section>
	{:else if detailShown && openId !== null && mode === 'stack'}
		<section
			aria-label="Open item"
			class="mx-auto flex max-w-detail-pane flex-col gap-md pb-section"
		>
			<div class="flex items-center justify-between gap-md">
				<button
					type="button"
					onclick={() => void close()}
					class="group inline-flex min-h-touch items-center gap-xs rounded-control px-md font-interface text-section-tab text-ink-faded transition-colors hover:bg-oak-raised hover:text-ink {FOCUS_RING}"
				>
					<ChevronLeft size={16} class="transition-transform group-hover:-translate-x-0.5" />
					{backLabel}
				</button>
				{@render openPage(openId)}
			</div>
			{@render detail(openId)}
		</section>
	{/if}
</div>
