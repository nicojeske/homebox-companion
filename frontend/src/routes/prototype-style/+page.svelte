<script lang="ts">
	/**
	 * PROTOTYPE (branch prototype/visual-language, throwaway): two visual languages on the decided screens.
	 * ?variant=A|B|C|D|E, ?screen=home|item|move|scan (phone width shows one screen), ?state=home|lent|overdue|gone.
	 * Wide windows show all four phone screens side by side. ←/→ cycles variants.
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { dev } from '$app/environment';
	import { ChevronLeft, ChevronRight } from 'lucide-svelte';
	import { ps, VARIANTS, SCREENS, type Variant, type Screen, type ItemState } from '$lib/prototype/visual-language/state.svelte';
	import Assembly from '$lib/prototype/visual-language/Assembly.svelte';
	import Board from '$lib/prototype/visual-language/Board.svelte';
	import Catalogue from '$lib/prototype/visual-language/Catalogue.svelte';
	import Cabinet from '$lib/prototype/visual-language/Cabinet.svelte';
	import Grid from '$lib/prototype/visual-language/Grid.svelte';
	import CxStack from '$lib/prototype/visual-language/CxStack.svelte';
	import CxCabinet from '$lib/prototype/visual-language/CxCabinet.svelte';
	import CxHand from '$lib/prototype/visual-language/CxHand.svelte';

	onMount(() => {
		const q = page.url.searchParams;
		const v = q.get('variant');
		if (v && VARIANTS.some((x) => x.key === v)) ps.variant = v as Variant;
		const s = q.get('screen');
		if (s && SCREENS.some((x) => x.key === s)) ps.screen = s as Screen;
		const st = q.get('state');
		if (st === 'home' || st === 'lent' || st === 'overdue' || st === 'gone') ps.itemState = st;
	});

	function sync() {
		const url = new URL(page.url);
		url.searchParams.set('variant', ps.variant);
		url.searchParams.set('screen', ps.screen);
		url.searchParams.set('state', ps.itemState);
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.pathname + url.search, { replaceState: true, noScroll: true, keepFocus: true });
	}
	function step(d: number) {
		const i = VARIANTS.findIndex((x) => x.key === ps.variant);
		ps.variant = VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key as Variant;
		sync();
	}
	function onKey(e: KeyboardEvent) {
		if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return;
		if (e.key === 'ArrowLeft') step(-1);
		if (e.key === 'ArrowRight') step(1);
	}
	const VIEWS = { A: Assembly, B: Board, C: Catalogue, D: Cabinet, E: Grid, CS: CxStack, CC: CxCabinet, CH: CxHand };
	const FLAVOR = { C: 'night' } as const;
	const View = $derived(VIEWS[ps.variant]);
	const flavor = $derived(FLAVOR[ps.variant as keyof typeof FLAVOR]);
	const current = $derived(VARIANTS.find((x) => x.key === ps.variant));
	const states: ItemState[] = ['home', 'lent', 'overdue', 'gone'];
</script>

<svelte:head>
	<meta name="color-scheme" content="dark" />
	<meta name="darkreader-lock" />
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&family=Red+Hat+Mono:wght@400;500&family=Barlow:wght@400;500;600;700&family=Barlow+Semi+Condensed:wght@500;600;700&family=Barlow+Condensed:wght@600;700&family=Martian+Mono:wght@400;500&family=Libre+Franklin:wght@400;500;600;700;800&family=Courier+Prime:wght@400;700&family=Chivo:wght@400;500;600;700;800;900&family=Chivo+Mono:wght@400;500&family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap"
		rel="stylesheet"
	/>
</svelte:head>
<svelte:window onkeydown={onKey} />

<div class="stage">
	<div class="frames">
		{#each SCREENS as s (s.key)}
			<figure class="frame" class:solo={ps.screen === s.key}>
				<div class="device"><View screen={s.key} {flavor} /></div>
				<figcaption>{s.name}</figcaption>
			</figure>
		{/each}
	</div>
</div>

{#if dev}
	<div class="bar">
		<button onclick={() => step(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button>
		<b>{current?.key} · {current?.name}</b>
		<button onclick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
		<span class="sep"></span>
		<span class="narrow-only">
			{#each SCREENS as s (s.key)}
				<button class:on={ps.screen === s.key} onclick={() => { ps.screen = s.key; sync(); }}>{s.name}</button>
			{/each}
			<span class="sep"></span>
		</span>
		<span class="lbl">Item</span>
		{#each states as s (s)}
			<button class:on={ps.itemState === s} onclick={() => { ps.itemState = s; sync(); }}>{s}</button>
		{/each}
		<span class="sep"></span>
		<span class="lbl">Move</span>
		<button onclick={() => ps.simulateScan()}>scan item</button>
		<button onclick={() => ps.simulateFail()}>wrong code</button>
		<span class="sep"></span>
		<span class="lbl">Camera</span>
		<button onclick={() => ps.simulateCamera()}>read</button>
		<button onclick={() => ps.simulateCamera(true)}>fail</button>
	</div>
{/if}

<style>
	.stage { color-scheme: dark; min-height: 100dvh; background: #08080a; padding: 28px 24px 110px; overflow-x: auto; }
	.frames { display: flex; gap: 28px; justify-content: center; min-width: max-content; }
	.frame { margin: 0; display: flex; flex-direction: column; align-items: center; gap: 10px; }
	.device { width: 390px; height: 844px; border-radius: 28px; overflow: hidden; box-shadow: 0 0 0 1px #2a2a2e, 0 20px 50px rgba(0, 0, 0, 0.6); }
	figcaption { color: #8d8d96; font: 600 13px system-ui, sans-serif; }
	.bar { position: fixed; left: 50%; bottom: 14px; z-index: 90; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 2px; max-width: calc(100vw - 16px); padding: 4px 6px; transform: translateX(-50%); background: #000; color: #fff; border: 2px solid #e879f9; border-radius: 18px; font: 12px system-ui, sans-serif; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6); }
	.bar button { padding: 5px 8px; border-radius: 999px; color: #fff; background: none; border: 0; cursor: pointer; }
	.bar button:hover { background: rgba(255, 255, 255, 0.15); }
	.bar button.on { background: #d946ef; }
	.bar b { padding: 0 4px; white-space: nowrap; }
	.lbl { color: #a1a1aa; padding: 0 2px 0 4px; }
	.sep { width: 1px; height: 16px; margin: 0 4px; background: rgba(255, 255, 255, 0.3); }
	.narrow-only { display: none; }
	@media (max-width: 900px) {
		.stage { padding: 0; }
		.frames { min-width: 0; }
		.frame { display: none; }
		.frame.solo { display: flex; width: 100%; }
		.device { width: 100vw; height: 100dvh; border-radius: 0; box-shadow: none; }
		figcaption { display: none; }
		.narrow-only { display: contents; }
		.bar { bottom: 96px; }
	}
</style>
