<script lang="ts">
	// PROTOTYPE switcher: ←/→ cycles variants, screen and device toggles, Simulate fakes scans.
	import { ChevronLeft, ChevronRight, FlaskConical } from 'lucide-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { dev } from '$app/environment';
	import { ps, VARIANTS, fmtAid, type Variant, type Screen } from './state.svelte';

	let simOpen = $state(false);
	let spare = $state(1500);
	function sync() {
		const url = new URL(page.url);
		url.searchParams.set('variant', ps.variant);
		url.searchParams.set('screen', ps.screen);
		url.searchParams.set('device', ps.device);
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.pathname + url.search, { replaceState: true, noScroll: true, keepFocus: true });
	}
	function setVariant(v: Variant) {
		ps.variant = v;
		ps.formOpen = null;
		ps.sheet = null;
		ps.editing = false;
		ps.clearSel();
		if (ps.screen === 'onboard') ps.startOnboarding();
		sync();
	}
	function setScreen(s: Screen) {
		ps.screen = s;
		if (s === 'onboard' && !ps.drafts.length) ps.startOnboarding();
		sync();
	}
	function step(d: number) {
		const i = VARIANTS.findIndex((x) => x.key === ps.variant);
		setVariant(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key);
	}
	function onKey(e: KeyboardEvent) {
		if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
		if (e.key === 'ArrowLeft') step(-1);
		if (e.key === 'ArrowRight') step(1);
	}
	const current = $derived(VARIANTS.find((x) => x.key === ps.variant));
	const btn = 'rounded-full border border-white/30 px-2.5 py-1 hover:bg-white/15';
</script>

<svelte:window onkeydown={onKey} />

{#if dev}
	{#if simOpen}
		<div class="fixed top-28 right-2 z-[80] max-h-[70dvh] w-[min(92vw,19rem)] overflow-y-auto rounded-2xl border-2 border-fuchsia-400 bg-black/95 p-3 text-xs text-white shadow-2xl lg:top-4">
			<div class="mb-1 font-semibold text-fuchsia-300">Simulate</div>
			{#if !ps.touch}
				<div class="mb-2 text-white/60">Mouse device: no scanning, onboarding is touch-only (decided).</div>
			{:else}
				<div class="mb-1 text-white/50">{ps.taskActive ? 'Scans go to the onboarding task' : 'Global scan rule (outside a task)'}</div>
				<div class="flex flex-wrap gap-1.5">
					<button class="{btn} border-fuchsia-300/60" onclick={() => ps.scan({ kind: 'spare', aid: spare++ })}>Spare tag {fmtAid(spare)}</button>
					<button class={btn} onclick={() => ps.scan({ kind: 'used', itemId: 'i11' })}>Tag in use (Claw hammer)</button>
					<button class={btn} onclick={() => ps.scan({ kind: 'location', id: 'gar-s3' })}>Location: Garage › Shelf 3</button>
					<button class={btn} onclick={() => ps.scan({ kind: 'location', id: 'gar-s2b' })}>Location: Shelf 2 › Box B</button>
					<button class={btn} onclick={() => ps.scan({ kind: 'barcode', raw: '4000896012345' })}>Barcode already on Spirit level</button>
					<button class={btn} onclick={() => ps.scan({ kind: 'barcode', raw: '8710103812345' })}>New product barcode</button>
					<button class={btn} onclick={() => ps.scan({ kind: 'item', id: 'i9' })}>Item tag (Hedge trimmer)</button>
				</div>
			{/if}
			<div class="mt-3 mb-1 text-fuchsia-300">Shortcuts</div>
			<div class="flex flex-wrap gap-1.5">
				{#if ps.screen === 'onboard'}<button class={btn} onclick={() => ps.quickFill()}>Take 3 photos</button>{/if}
				<button class={btn} onclick={() => setScreen('onboard')}>Restart onboarding</button>
				<button class={btn} onclick={() => { ps.screen = 'location'; ps.openLoc('gar-empty'); sync(); }}>Open an empty location</button>
				<button class={btn} onclick={() => ps.reset()}>Reset data</button>
			</div>
		</div>
	{/if}
	<div class="fixed {ps.taskActive ? 'top-[6.1rem]' : 'top-[3.9rem]'} left-1/2 z-[80] flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-full border-2 border-fuchsia-400 bg-black px-1 py-0.5 text-[11px] text-white shadow-2xl lg:top-auto lg:bottom-3 lg:left-auto lg:right-3 lg:translate-x-0 lg:text-xs">
		<button class="rounded-full p-1.5 hover:bg-white/20" onclick={() => step(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button>
		<span class="px-1 font-semibold">{current?.key}<span class="hidden sm:inline"> · {ps.screen === 'onboard' ? current?.onboard : current?.location}</span></span>
		<button class="rounded-full p-1.5 hover:bg-white/20" onclick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
		<span class="mx-1 h-4 w-px bg-white/30"></span>
		{#each [['onboard', 'shelf'], ['location', 'loc']] as const as [s, l] (s)}
			<button class="rounded-full px-2 py-1 {ps.screen === s ? 'bg-fuchsia-500' : 'hover:bg-white/20'}" onclick={() => setScreen(s)}>{l}</button>
		{/each}
		<span class="mx-1 h-4 w-px bg-white/30"></span>
		{#each ['touch', 'mouse'] as const as d (d)}
			<button class="rounded-full px-2 py-1 {ps.device === d ? 'bg-fuchsia-500' : 'hover:bg-white/20'}" onclick={() => { ps.device = d; sync(); }}>{d}</button>
		{/each}
		<span class="mx-1 h-4 w-px bg-white/30"></span>
		<button aria-label="Simulate" class="flex items-center gap-1 rounded-full px-2 py-1 {simOpen ? 'bg-fuchsia-500' : 'hover:bg-white/20'}" onclick={() => (simOpen = !simOpen)}><FlaskConical size={14} /><span class="hidden sm:inline"> Simulate</span></button>
	</div>
{/if}
