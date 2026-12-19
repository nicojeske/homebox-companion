<script lang="ts">
	// PROTOTYPE switcher: ←/→ cycles variants, device toggle, Simulate fakes scans and BLE events.
	import { ChevronLeft, ChevronRight, FlaskConical } from 'lucide-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { dev } from '$app/environment';
	import { ps, VARIANTS, type Variant, type Code } from './state.svelte';

	// open by default beside the phone column on wide screens, closed on a real phone
	let simOpen = $state(typeof window !== 'undefined' && window.innerWidth >= 1024);
	function setVariant(v: Variant) {
		ps.variant = v;
		ps.sheet = null;
		ps.cameraOpen = false;
		const url = new URL(page.url);
		url.searchParams.set('variant', v);
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.pathname + url.search, { replaceState: true, noScroll: true, keepFocus: true });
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
	type Sim = [string, () => Code];
	const sims: Sim[] = [
		['Item: drill', () => ps.itemCode('i1')],
		['Item: bit set', () => ps.itemCode('i2')],
		['Item: lent (stove)', () => ps.itemCode('i3')],
		['Item: gone (router)', () => ps.itemCode('i5')],
		['Item: tent', () => ps.itemCode('i4')],
		['Location: Garage › Shelf 2', () => ps.locCode(0)],
		['Location: Attic', () => ps.locCode(4)],
		['Spare asset tag', () => ps.spareCode()],
		['Barcode: 1 match', () => ps.barcodeCode('one')],
		['Barcode: 2 matches', () => ps.barcodeCode('many')],
		['Barcode: lookup hit', () => ps.barcodeCode('none')],
		['Barcode: nothing', () => ps.barcodeCode('miss')],
		['Unknown text', () => ps.textCode()],
	];
	function fire(c: () => Code) {
		// a camera scan outside a task first opens the one-shot camera, so it can be seen closing
		const camLive = ps.cameraOpen || ps.inTask;
		if (ps.source === 'camera' && !camLive) {
			ps.cameraOpen = true;
			setTimeout(() => ps.scan(c()), 900);
			return;
		}
		ps.scan(c());
	}
</script>

<svelte:window onkeydown={onKey} />

{#if dev}
	{#if simOpen}
		<div class="fixed top-28 right-2 z-[80] max-h-[70dvh] overflow-y-auto w-[min(92vw,19rem)] rounded-2xl border-2 border-fuchsia-400 bg-black/95 p-3 text-xs text-white shadow-2xl lg:top-4">
			<div class="mb-1 flex items-center gap-2 font-semibold text-fuchsia-300">
				Simulate a scan
				<span class="flex-1"></span>
				{#each ['ble', 'camera'] as const as src (src)}
					<button class="rounded-full px-2 py-0.5 {ps.source === src ? 'bg-fuchsia-500 text-white' : 'border border-white/30'}" onclick={() => (ps.source = src)}>{src === 'ble' ? 'BLE' : 'camera'}</button>
				{/each}
			</div>
			<div class="mb-2 text-[10px] text-white/50">
				{ps.source === 'ble' ? 'Scanner trigger: arrives on any screen.' : 'Camera: open it with Scan (or it runs in the move task).'}
			</div>
			<div class="flex flex-wrap gap-1.5">
				{#each sims as [label, c] (label)}
					<button class="rounded-full border border-white/30 px-2.5 py-1 hover:bg-white/15" onclick={() => fire(c)}>{label}</button>
				{/each}
				<button class="rounded-full border border-fuchsia-300/60 px-2.5 py-1 hover:bg-white/15" onclick={() => ps.burst()}>Burst: 5 fast scans</button>
			</div>
			<div class="mt-3 mb-1 text-fuchsia-300">Scanner link</div>
			<div class="flex flex-wrap gap-1.5">
				<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => ps.bleDrop(true)}>Drops, reconnects silently</button>
				<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => ps.bleDrop(false)}>Drops, needs a tap</button>
			</div>
			<div class="mt-3 mb-1 text-fuchsia-300">Jump to</div>
			<div class="flex flex-wrap gap-1.5">
				<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => ps.home()}>Home</button>
				<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => { ps.home(); ps.startMove(); }}>Move task</button>
				<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => ps.open({ kind: 'add', preset: '' })}>Quick-add (a task)</button>
				<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => { ps.log = []; ps.dest = null; ps.bins = []; }}>Reset move</button>
			</div>
		</div>
	{/if}
	<div class="fixed top-[3.9rem] left-1/2 z-[80] flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-full border-2 border-fuchsia-400 bg-black px-1 py-0.5 text-[11px] text-white shadow-2xl lg:top-auto lg:bottom-3 lg:left-auto lg:right-3 lg:translate-x-0 lg:text-xs">
		<button class="rounded-full p-1.5 hover:bg-white/20" onclick={() => step(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button>
		<span class="px-1 font-semibold">{current?.key}<span class="hidden sm:inline"> · {current?.name}</span></span>
		<button class="rounded-full p-1.5 hover:bg-white/20" onclick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
		<span class="mx-1 h-4 w-px bg-white/30"></span>
		{#each ['touch', 'mouse'] as const as d (d)}
			<button class="rounded-full px-2 py-1 {ps.device === d ? 'bg-fuchsia-500' : 'hover:bg-white/20'}" onclick={() => (ps.device = d)}>{d}</button>
		{/each}
		<span class="mx-1 h-4 w-px bg-white/30"></span>
		<button class="flex items-center gap-1 rounded-full px-2 py-1 {simOpen ? 'bg-fuchsia-500' : 'hover:bg-white/20'}" onclick={() => (simOpen = !simOpen)}><FlaskConical size={14} /> Simulate</button>
	</div>
{/if}
