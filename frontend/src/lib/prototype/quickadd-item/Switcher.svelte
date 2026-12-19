<script lang="ts">
	// PROTOTYPE switcher: ←/→ cycles variants, device toggle forces touch/mouse, Simulate fakes input.
	import { ChevronLeft, ChevronRight, FlaskConical } from 'lucide-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { dev } from '$app/environment';
	import { qa, VARIANTS, type Variant } from './state.svelte';

	let simOpen = $state(false);
	const onAdd = $derived(page.url.pathname.endsWith('/add'));

	function setVariant(v: Variant) {
		qa.variant = v;
		const url = new URL(page.url);
		url.searchParams.set('variant', v);
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.pathname + url.search, { replaceState: true, noScroll: true, keepFocus: true });
	}
	function step(d: number) {
		const i = VARIANTS.findIndex((x) => x.key === qa.variant);
		setVariant(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key);
	}
	function onKey(e: KeyboardEvent) {
		if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
		if (e.key === 'ArrowLeft') step(-1);
		if (e.key === 'ArrowRight') step(1);
	}
	const current = $derived(VARIANTS.find((x) => x.key === qa.variant));
	const devices = ['auto', 'touch', 'mouse'] as const;

	type Sim = [string, () => void];
	const addSims: Sim[] = [
		['Photo (AI runs)', () => qa.addPhoto()],
		['AI unavailable', () => qa.aiDown()],
		['Barcode: found', () => qa.scanBarcode('new')],
		['Barcode: on an item', () => qa.scanBarcode('known')],
		['Barcode: had one, gone', () => qa.scanBarcode('gone')],
		['Barcode: not found', () => qa.scanBarcode('miss')],
		['Barcode: daily limit', () => qa.scanBarcode('limit')],
		['Spare asset tag', () => qa.scanSpareTag()],
		['Tag in use', () => qa.scanTagInUse('add')],
		['Location tag', () => qa.scanLocation()],
	];
	const itemSims: Sim[] = [
		['State: at home', () => (qa.itemState = 'home')],
		['State: lent', () => (qa.itemState = 'lent')],
		['State: overdue', () => (qa.itemState = 'overdue')],
		['State: gone', () => (qa.itemState = 'gone')],
		['Toggle tagged', () => (qa.itemTagged = !qa.itemTagged)],
		['Edit: tag in use', () => qa.scanTagInUse('item')],
	];
	function presets(from: string, draft = false) {
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(`/prototype-qa/add?variant=${qa.variant}${from ? '&from=' + from : ''}${draft ? '&draft=1' : ''}`, { replaceState: true });
		qa.setPreset(from || null, draft);
	}
</script>

<svelte:window onkeydown={onKey} />

{#if dev}
	{#if simOpen}
		<div class="fixed top-28 left-1/2 z-[80] w-[min(94vw,34rem)] lg:top-auto -translate-x-1/2 rounded-2xl border-2 border-fuchsia-400 bg-black/95 p-3 text-xs text-white shadow-2xl lg:bottom-16">
			<div class="mb-2 font-semibold text-fuchsia-300">Simulate ({onAdd ? 'quick-add' : 'item page'})</div>
			<div class="flex flex-wrap gap-1.5">
				{#each onAdd ? addSims : itemSims as [label, fn] (label)}
					<button class="rounded-full border border-white/30 px-2.5 py-1 hover:bg-white/15" onclick={fn}>{label}</button>
				{/each}
			</div>
			{#if onAdd}
				<div class="mb-1 mt-3 text-fuchsia-300">Ways in</div>
				<div class="flex flex-wrap gap-1.5">
					<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => presets('')}>Add button</button>
					<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => presets('location')}>Add here (location page)</button>
					<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => presets('tag')}>New item with this tag</button>
					<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => presets('barcode')}>Add as new item (barcode)</button>
					<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => presets('', true)}>Reopen with draft</button>
					<button class="rounded-full border border-white/30 px-2.5 py-1" onclick={() => presets('tag', true)}>Tag way in + draft</button>
				</div>
			{/if}
		</div>
	{/if}
	<div class="fixed top-[3.9rem] left-1/2 z-[80] flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-full border-2 border-fuchsia-400 bg-black px-1 py-0.5 text-[11px] text-white shadow-2xl lg:top-auto lg:bottom-3 lg:text-xs">
		<button class="rounded-full p-1.5 hover:bg-white/20" onclick={() => step(-1)} aria-label="Previous variant"><ChevronLeft size={16} /></button>
		<span class="px-1 font-semibold">{current?.key}<span class="hidden sm:inline"> · {current?.name}</span></span>
		<button class="rounded-full p-1.5 hover:bg-white/20" onclick={() => step(1)} aria-label="Next variant"><ChevronRight size={16} /></button>
		<span class="mx-1 h-4 w-px bg-white/30"></span>
		{#each devices as d (d)}
			<button class="rounded-full px-2 py-1 {qa.device === d ? 'bg-fuchsia-500' : 'hover:bg-white/20'}" onclick={() => (qa.device = d)}>{d}</button>
		{/each}
		<span class="mx-1 h-4 w-px bg-white/30"></span>
		<button class="flex items-center gap-1 rounded-full px-2 py-1 {simOpen ? 'bg-fuchsia-500' : 'hover:bg-white/20'}" onclick={() => (simOpen = !simOpen)}><FlaskConical size={14} /> Simulate</button>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
		<a class="rounded-full px-2 py-1 hover:bg-white/20" href="/prototype-qa/{onAdd ? 'item' : 'add'}?variant={qa.variant}">→ {onAdd ? 'Item' : 'Add'}</a>
	</div>
{/if}
