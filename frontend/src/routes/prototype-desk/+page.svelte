<script lang="ts">
	/**
	 * PROTOTYPE (branch prototype/desk-light, throwaway): desktop layout and light theme for the
	 * night-drawer look. See $lib/prototype/desk-light/state.svelte.ts for the plan and the URL keys.
	 * ←/→ cycles desk variants, T cycles themes.
	 */
	import '$lib/prototype/desk-light/themes.css';
	import '$lib/prototype/desk-light/base.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { dev } from '$app/environment';
	import { ChevronLeft, ChevronRight } from 'lucide-svelte';
	import {
		dp, VARIANTS, THEMES, DESK_SCREENS, PHONE_SCREENS,
		type Variant, type Theme, type DeskScreen, type PhoneScreen, type ItemState
	} from '$lib/prototype/desk-light/state.svelte';
	import DeskA from '$lib/prototype/desk-light/DeskA.svelte';
	import DeskB from '$lib/prototype/desk-light/DeskB.svelte';
	import DeskC from '$lib/prototype/desk-light/DeskC.svelte';
	import Phone from '$lib/prototype/desk-light/Phone.svelte';

	onMount(() => {
		const q = page.url.searchParams;
		const v = q.get('variant');
		if (v && VARIANTS.some((x) => x.key === v)) dp.variant = v as Variant;
		const t = q.get('theme');
		if (t && THEMES.some((x) => x.key === t)) dp.theme = t as Theme;
		if (q.get('view') === 'phone') dp.view = 'phone';
		const s = q.get('screen');
		if (s && DESK_SCREENS.some((x) => x.key === s)) dp.screen = s as DeskScreen;
		const ps = q.get('pscreen');
		if (ps && PHONE_SCREENS.some((x) => x.key === ps)) dp.phoneScreen = ps as PhoneScreen;
		const st = q.get('state');
		if (st === 'home' || st === 'lent' || st === 'overdue' || st === 'gone') dp.itemState = st as ItemState;
	});

	function sync() {
		const url = new URL(page.url);
		url.searchParams.set('variant', dp.variant);
		url.searchParams.set('theme', dp.theme);
		url.searchParams.set('view', dp.view);
		url.searchParams.set('screen', dp.screen);
		url.searchParams.set('state', dp.itemState);
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.pathname + url.search, { replaceState: true, noScroll: true, keepFocus: true });
	}
	function cycle<T extends { key: string }>(list: T[], cur: string, d: number) {
		const i = list.findIndex((x) => x.key === cur);
		return list[(i + d + list.length) % list.length].key;
	}
	function stepVariant(d: number) {
		dp.variant = cycle(VARIANTS, dp.variant, d) as Variant;
		sync();
	}
	function stepTheme(d: number) {
		dp.theme = cycle(THEMES, dp.theme, d) as Theme;
		sync();
	}
	function onKey(e: KeyboardEvent) {
		if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return;
		if (e.key === 'ArrowLeft') stepVariant(-1);
		if (e.key === 'ArrowRight') stepVariant(1);
		if (e.key === 't' || e.key === 'T') stepTheme(e.shiftKey ? -1 : 1);
	}
	const DESKS = { A: DeskA, B: DeskB, C: DeskC };
	const Desk = $derived(DESKS[dp.variant]);
	const cur = $derived(VARIANTS.find((x) => x.key === dp.variant));
	const states: ItemState[] = ['home', 'lent', 'overdue', 'gone'];
</script>

<svelte:head>
	<meta name="darkreader-lock" />
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link href="https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700;800&family=Courier+Prime:wght@400;700&display=swap" rel="stylesheet" />
</svelte:head>
<svelte:window onkeydown={onKey} />

{#if dp.view === 'desk'}
	<div class="desk dl th-{dp.theme}">
		<Desk screen={dp.screen} />
	</div>
{:else}
	<div class="stage">
		<div class="frames">
			{#each PHONE_SCREENS as s (s.key)}
				<figure class="frame">
					<div class="device dl th-{dp.theme}"><Phone screen={s.key} /></div>
					<figcaption>{s.name}</figcaption>
				</figure>
			{/each}
		</div>
	</div>
{/if}

{#if dev}
	<div class="bar">
		<button class:on={dp.view === 'desk'} onclick={() => { dp.view = 'desk'; sync(); }}>Desk</button>
		<button class:on={dp.view === 'phone'} onclick={() => { dp.view = 'phone'; sync(); }}>Phone</button>
		<span class="sep"></span>
		{#if dp.view === 'desk'}
			<button onclick={() => stepVariant(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button>
			<b title={cur?.gist}>{cur?.key} · {cur?.name}</b>
			<button onclick={() => stepVariant(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
			<span class="sep"></span>
			{#each DESK_SCREENS as s (s.key)}
				<button class:on={dp.screen === s.key} onclick={() => { dp.screen = s.key; sync(); }}>{s.name}</button>
			{/each}
			<span class="sep"></span>
		{/if}
		<span class="lbl">Theme</span>
		{#each THEMES as t (t.key)}
			<button class:on={dp.theme === t.key} onclick={() => { dp.theme = t.key; sync(); }}>{t.name}</button>
		{/each}
		<span class="sep"></span>
		<span class="lbl">Item</span>
		{#each states as s (s)}
			<button class:on={dp.itemState === s} onclick={() => { dp.itemState = s; sync(); }}>{s}</button>
		{/each}
	</div>
{/if}

<style>
	:global(body) { margin: 0; }
	.desk { position: fixed; inset: 0; }
	.stage { min-height: 100dvh; background: #08080a; padding: 28px 24px 110px; overflow-x: auto; }
	.frames { display: flex; gap: 28px; justify-content: center; min-width: max-content; }
	.frame { margin: 0; display: flex; flex-direction: column; align-items: center; gap: 10px; }
	.device { width: 390px; height: 844px; border-radius: 28px; box-shadow: 0 0 0 1px #2a2a2e, 0 20px 50px rgba(0, 0, 0, 0.6); }
	figcaption { color: #8d8d96; font: 600 13px system-ui, sans-serif; }
	.bar { position: fixed; left: 50%; bottom: 10px; z-index: 90; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 2px; max-width: calc(100vw - 16px); padding: 4px 6px; transform: translateX(-50%); background: #000; color: #fff; border: 2px solid #e879f9; border-radius: 18px; font: 12px system-ui, sans-serif; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6); opacity: 0.94; }
	.bar button { padding: 5px 8px; border-radius: 999px; color: #fff; background: none; border: 0; cursor: pointer; }
	.bar button:hover { background: rgba(255, 255, 255, 0.15); }
	.bar button.on { background: #d946ef; }
	.bar b { padding: 0 4px; white-space: nowrap; }
	.lbl { color: #a1a1aa; padding: 0 2px 0 4px; }
	.sep { width: 1px; height: 16px; margin: 0 4px; background: rgba(255, 255, 255, 0.3); }
</style>
