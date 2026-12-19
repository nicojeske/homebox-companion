<script lang="ts">
	// PROTOTYPE switcher: ←/→ cycles variants, device toggle, Simulate fakes scans during a room walk.
	import { ChevronLeft, ChevronRight, FlaskConical } from 'lucide-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { dev } from '$app/environment';
	import { cp, VARIANTS, isTagged, type Variant } from './state.svelte';

	let simOpen = $state(false);
	function setVariant(v: Variant) {
		cp.variant = v;
		cp.sheet = null;
		cp.focus = null;
		cp.kindOpen = null;
		cp.roomOpen = null;
		cp.deskOpen = false;
		cp.walking = null;
		cp.oneByOne = false;
		cp.queueKinds = [];
		cp.clearSel();
		const url = new URL(page.url);
		url.searchParams.set('variant', v);
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.pathname + url.search, { replaceState: true, noScroll: true, keepFocus: true });
	}
	function step(d: number) {
		const i = VARIANTS.findIndex((x) => x.key === cp.variant);
		setVariant(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key);
	}
	function onKey(e: KeyboardEvent) {
		if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
		if (e.key === 'ArrowLeft') step(-1);
		if (e.key === 'ArrowRight') step(1);
	}
	const current = $derived(VARIANTS.find((x) => x.key === cp.variant));
	const roomItems = $derived(cp.walking ? cp.items.filter((i) => cp.roomOf(i.loc) === cp.walking && i.state !== 'gone') : []);
	let spare = $state(1400);
</script>

<svelte:window onkeydown={onKey} />

{#if dev}
	{#if simOpen}
		<div class="fixed top-28 right-2 z-[80] max-h-[70dvh] w-[min(92vw,19rem)] overflow-y-auto rounded-2xl border-2 border-fuchsia-400 bg-black/95 p-3 text-xs text-white shadow-2xl lg:top-4">
			<div class="mb-1 font-semibold text-fuchsia-300">Simulate a scan</div>
			{#if !cp.touch}
				<div class="text-white/60">Mouse device: no scanning (decided). Switch to touch.</div>
			{:else if !cp.walking}
				<div class="mb-2 text-white/60">Start a room walk first; outside one, scans follow the global rule.</div>
				<div class="flex flex-wrap gap-1.5">
					{#each cp.rooms as r (r.id)}
						<button class="rounded-full border border-white/30 px-2.5 py-1 hover:bg-white/15" onclick={() => cp.startWalk(r.id)}>Walk {r.name}</button>
					{/each}
				</div>
			{:else}
				<div class="mb-1 text-white/50">Item tags in {cp.loc(cp.walking)?.name} (untagged ones can't be scanned; tap to focus instead)</div>
				<div class="flex flex-wrap gap-1.5">
					{#each roomItems.filter((i) => isTagged(i.aid)) as it (it.id)}
						<button class="rounded-full border border-white/30 px-2.5 py-1 hover:bg-white/15" onclick={() => cp.scan({ kind: 'item', id: it.id })}>{it.name}</button>
					{/each}
					<button class="rounded-full border border-white/30 px-2.5 py-1 hover:bg-white/15" onclick={() => cp.scan({ kind: 'item', id: 'b1' })}>Camping stove (other room)</button>
				</div>
				<div class="mt-2 mb-1 text-white/50">Other codes</div>
				<div class="flex flex-wrap gap-1.5">
					<button class="rounded-full border border-fuchsia-300/60 px-2.5 py-1 hover:bg-white/15" onclick={() => cp.scan({ kind: 'spare', aid: spare++ })}>Spare asset tag</button>
					<button class="rounded-full border border-fuchsia-300/60 px-2.5 py-1 hover:bg-white/15" onclick={() => cp.scan({ kind: 'spare', aid: 164 })}>Tag 000-164 (shared)</button>
					<button class="rounded-full border border-white/30 px-2.5 py-1 hover:bg-white/15" onclick={() => cp.scan({ kind: 'location', id: 'gar-s3' })}>Location: Garage › Shelf 3</button>
					<button class="rounded-full border border-white/30 px-2.5 py-1 hover:bg-white/15" onclick={() => cp.scan({ kind: 'location', id: 'kit-d' })}>Location: Kitchen › Drawer</button>
					<button class="rounded-full border border-white/30 px-2.5 py-1 hover:bg-white/15" onclick={() => cp.scan({ kind: 'barcode', raw: '4006381333931' })}>Product barcode</button>
				</div>
			{/if}
			<div class="mt-3 mb-1 text-fuchsia-300">Other</div>
			<div class="flex flex-wrap gap-1.5">
				<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => (cp.showDismissed = !cp.showDismissed)}>{cp.showDismissed ? 'Hide' : 'Show'} dismissed</button>
				<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => cp.reset()}>Reset data</button>
			</div>
		</div>
	{/if}
	<div class="fixed top-[3.9rem] left-1/2 z-[80] flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-full border-2 border-fuchsia-400 bg-black px-1 py-0.5 text-[11px] text-white shadow-2xl lg:top-auto lg:bottom-3 lg:left-auto lg:right-3 lg:translate-x-0 lg:text-xs">
		<button class="rounded-full p-1.5 hover:bg-white/20" onclick={() => step(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button>
		<span class="px-1 font-semibold">{current?.key}<span class="hidden sm:inline"> · {current?.name}</span></span>
		<button class="rounded-full p-1.5 hover:bg-white/20" onclick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
		<span class="mx-1 h-4 w-px bg-white/30"></span>
		{#each ['touch', 'mouse'] as const as d (d)}
			<button class="rounded-full px-2 py-1 {cp.device === d ? 'bg-fuchsia-500' : 'hover:bg-white/20'}" onclick={() => { cp.device = d; if (d === 'mouse') cp.walking = null; }}>{d}</button>
		{/each}
		<span class="mx-1 h-4 w-px bg-white/30"></span>
		<button class="flex items-center gap-1 rounded-full px-2 py-1 {simOpen ? 'bg-fuchsia-500' : 'hover:bg-white/20'}" onclick={() => (simOpen = !simOpen)}><FlaskConical size={14} /> Simulate</button>
	</div>
{/if}
