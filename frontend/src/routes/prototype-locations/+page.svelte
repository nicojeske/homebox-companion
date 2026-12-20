<script lang="ts">
	/**
	 * PROTOTYPE (branch prototype/locations-tree, throwaway): the Locations tree screen.
	 * See $lib/prototype/locations-tree/state.svelte.ts for the plan and the URL keys.
	 * ←/→ cycles variants, T toggles the theme.
	 */
	import '$lib/prototype/desk-light/themes.css';
	import '$lib/prototype/desk-light/base.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { dev } from '$app/environment';
	import {
		ChevronLeft,
		ChevronRight,
		Plus,
		Search,
		Printer,
		ListChecks,
		HandHelping,
		Archive,
		MapPin,
		MessageCircle,
		Settings,
		House,
		ScanLine,
		Ellipsis,
		Bluetooth,
	} from 'lucide-svelte';
	import {
		p,
		VARIANTS,
		THEMES,
		type Variant,
		type Theme,
	} from '$lib/prototype/locations-tree/state.svelte';
	import VariantA from '$lib/prototype/locations-tree/VariantA.svelte';
	import VariantB from '$lib/prototype/locations-tree/VariantB.svelte';
	import VariantC from '$lib/prototype/locations-tree/VariantC.svelte';

	onMount(() => {
		const q = page.url.searchParams;
		const v = q.get('variant');
		if (v && VARIANTS.some((x) => x.key === v)) p.variant = v as Variant;
		const t = q.get('theme');
		if (t && THEMES.some((x) => x.key === t)) p.theme = t as Theme;
		if (q.get('view') === 'phone') p.view = 'phone';
		p.q = q.get('q') ?? '';
	});
	function sync() {
		const url = new URL(page.url);
		url.searchParams.set('variant', p.variant);
		url.searchParams.set('theme', p.theme);
		url.searchParams.set('view', p.view);
		if (p.q) url.searchParams.set('q', p.q);
		else url.searchParams.delete('q');
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.pathname + url.search, { replaceState: true, noScroll: true, keepFocus: true });
	}
	function step(d: number) {
		const i = VARIANTS.findIndex((x) => x.key === p.variant);
		p.variant = VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key;
		sync();
	}
	function onKey(e: KeyboardEvent) {
		if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return;
		if (e.key === 'ArrowLeft') step(-1);
		if (e.key === 'ArrowRight') step(1);
		if (e.key === 't' || e.key === 'T') {
			p.theme = p.theme === 'dark' ? 'day' : 'dark';
			sync();
		}
	}
	const V = { A: VariantA, B: VariantB, C: VariantC };
	const Cur = $derived(V[p.variant]);
	const cur = $derived(VARIANTS.find((x) => x.key === p.variant));
	const NAV = [
		{ g: 'Do', e: [{ l: 'Print tags', i: Printer, c: 'next 001-312' }] },
		{
			g: 'Check',
			e: [
				{ l: 'Cleanup', i: ListChecks, c: '12' },
				{ l: 'Lent out', i: HandHelping, c: '3' },
				{ l: 'Gone', i: Archive, c: '14' },
			],
		},
		{
			g: 'Find',
			e: [
				{ l: 'Search', i: Search },
				{ l: 'Locations', i: MapPin, on: true },
			],
		},
		{ g: 'Ask', e: [{ l: 'Chat', i: MessageCircle }] },
	];
</script>

<svelte:head>
	<meta name="darkreader-lock" />
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		href="https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700;800&family=Courier+Prime:wght@400;700&display=swap"
		rel="stylesheet"
	/>
</svelte:head>
<svelte:window onkeydown={onKey} />

{#if p.view === 'desk'}
	<div class="desk dl th-{p.theme}">
		<div class="shell">
			<aside class="side">
				<div class="brand"><span class="mark">HB</span><span>Homebox <em>Companion</em></span></div>
				<button class="btn-brass add"><Plus size={18} strokeWidth={2.75} /> Add item</button>
				<nav>
					<button class="nav home">Home</button>
					{#each NAV as g (g.g)}
						<div class="grp"><span class="gt">{g.g}</span></div>
						{#each g.e as e (e.l)}
							{@const Icon = e.i}
							<button class="nav" class:on={'on' in e && e.on}
								><Icon size={18} strokeWidth={2} /><span class="nl">{e.l}</span>{#if 'c' in e}<span
										class="nc">{e.c}</span
									>{/if}</button
							>
						{/each}
					{/each}
				</nav>
				<div class="side-foot">
					<button class="nav"
						><Settings size={18} strokeWidth={2} /><span class="nl">Settings</span></button
					>
				</div>
			</aside>
			<section class="main">
				<header class="top">
					<h1>Locations</h1>
					<label class="search top-search"
						><Search size={18} strokeWidth={2} /><span>Search the catalogue</span><kbd>/</kbd
						></label
					>
				</header>
				<div class="body scroll"><Cur device="desk" /></div>
			</section>
		</div>
		{#if p.toast}<div class="toast"><span>{p.toast}</span></div>{/if}
	</div>
{:else}
	<div class="stage">
		<div class="device dl th-{p.theme}">
			<header class="hdr">
				<button class="icon-btn" aria-label="Back"><ChevronLeft size={24} strokeWidth={2} /></button
				>
				<h1>Locations</h1>
				<span class="ble"><Bluetooth size={18} strokeWidth={2} /><i></i></span>
			</header>
			<main class="scroll pmain"><Cur device="phone" /></main>
			<nav class="tabs">
				<button><House size={22} strokeWidth={2} /><span>Home</span></button>
				<button><Search size={22} strokeWidth={2} /><span>Search</span></button>
				<button aria-label="Scan"
					><span class="disc"><ScanLine size={28} strokeWidth={2.5} /></span></button
				>
				<button
					><span class="badge-wrap"
						><ListChecks size={22} strokeWidth={2} /><b class="count">12</b></span
					><span>Cleanup</span></button
				>
				<button class="on"><Ellipsis size={22} strokeWidth={2} /><span>More</span></button>
			</nav>
			{#if p.toast}<div class="toast"><span>{p.toast}</span></div>{/if}
		</div>
	</div>
{/if}

{#if dev}
	<div class="bar">
		<button
			class:on={p.view === 'desk'}
			onclick={() => {
				p.view = 'desk';
				sync();
			}}>Desk</button
		>
		<button
			class:on={p.view === 'phone'}
			onclick={() => {
				p.view = 'phone';
				sync();
			}}>Phone</button
		>
		<span class="sep"></span>
		<button onclick={() => step(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button
		>
		<b title={cur?.gist}>{cur?.key} · {cur?.name}</b>
		<button onclick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
		<span class="sep"></span>
		<span class="lbl">Filter</span>
		{#each ['', 'top', 'box'] as q (q)}
			<button
				class:on={p.q === q}
				onclick={() => {
					p.q = q;
					sync();
				}}>{q || 'none'}</button
			>
		{/each}
		<span class="sep"></span>
		{#each THEMES as t (t.key)}
			<button
				class:on={p.theme === t.key}
				onclick={() => {
					p.theme = t.key;
					sync();
				}}>{t.name}</button
			>
		{/each}
	</div>
{/if}

<style>
	:global(body) {
		margin: 0;
	}
	.desk {
		position: fixed;
		inset: 0;
	}
	.shell {
		display: grid;
		grid-template-columns: 252px 1fr;
		height: 100%;
		min-height: 0;
	}
	.side {
		display: flex;
		flex-direction: column;
		min-height: 0;
		padding: 16px 14px 14px;
		background: var(--raised);
		border-right: 1px solid var(--edge);
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 4px 14px;
		font-weight: 800;
		font-size: 15px;
	}
	.brand em {
		font-style: normal;
		font-weight: 500;
		color: var(--ink-2);
	}
	.mark {
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		border-radius: 4px;
		background: var(--stock);
		border: 1px solid var(--edge);
		font-family: 'Courier Prime', monospace;
		font-size: 13px;
	}
	.add {
		width: 100%;
		margin-bottom: 8px;
	}
	.side nav {
		flex: 1;
		display: flex;
		flex-direction: column;
	}
	.grp {
		margin: 18px 0 6px;
		border-bottom: 3px solid var(--tab);
	}
	.gt {
		display: inline-block;
		height: 24px;
		margin-bottom: -3px;
		padding: 4px 10px 0;
		background: var(--tab);
		color: var(--tab-ink);
		border-radius: 6px 6px 0 0;
		font-size: 12px;
		font-weight: 800;
	}
	.nav {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 40px;
		padding: 0 10px;
		border-radius: 4px;
		color: var(--ink-2);
		font-weight: 600;
		font-size: 14px;
	}
	.nav.home {
		margin-top: 6px;
		color: var(--ink);
	}
	.nav.on {
		background: var(--brass-wash);
		color: var(--ink);
	}
	.nl {
		flex: 1;
	}
	.nc {
		font-size: 12px;
		font-weight: 700;
		color: var(--ink-2);
	}
	.side-foot {
		padding-top: 10px;
		border-top: 1px solid var(--edge);
	}
	.main {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}
	.top {
		display: flex;
		align-items: center;
		gap: 24px;
		padding: 14px 24px;
		border-bottom: 1px solid var(--edge);
	}
	.top h1 {
		margin: 0;
		min-width: 160px;
		font-size: 23px;
		font-weight: 800;
	}
	.top-search {
		flex: 1;
		max-width: 560px;
		min-height: 44px;
	}
	.body {
		flex: 1;
		min-height: 0;
		padding: 18px 28px 80px;
	}
	.desk .toast {
		left: auto;
		right: 24px;
		bottom: 70px;
		width: 420px;
	}

	.stage {
		min-height: 100dvh;
		background: #08080a;
		padding: 28px 24px 110px;
		display: flex;
		justify-content: center;
	}
	.device {
		width: 390px;
		height: 844px;
		border-radius: 28px;
		box-shadow:
			0 0 0 1px #2a2a2e,
			0 20px 50px rgba(0, 0, 0, 0.6);
	}
	.pmain {
		flex: 1;
		padding: 14px 14px 28px;
	}

	.bar {
		position: fixed;
		left: 50%;
		bottom: 10px;
		z-index: 90;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 2px;
		max-width: calc(100vw - 16px);
		padding: 4px 6px;
		transform: translateX(-50%);
		background: #000;
		color: #fff;
		border: 2px solid #e879f9;
		border-radius: 18px;
		font:
			12px system-ui,
			sans-serif;
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6);
		opacity: 0.94;
	}
	.bar button {
		padding: 5px 8px;
		border-radius: 999px;
		color: #fff;
		background: none;
		border: 0;
		cursor: pointer;
	}
	.bar button:hover {
		background: rgba(255, 255, 255, 0.15);
	}
	.bar button.on {
		background: #d946ef;
	}
	.bar b {
		padding: 0 4px;
		white-space: nowrap;
	}
	.lbl {
		color: #a1a1aa;
		padding: 0 2px 0 4px;
	}
	.sep {
		width: 1px;
		height: 16px;
		margin: 0 4px;
		background: rgba(255, 255, 255, 0.3);
	}
</style>
