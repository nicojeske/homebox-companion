<script lang="ts">
	/**
	 * PROTOTYPE: the decided shell (phone: header with BLE + Add, bottom tabs with centre Scan;
	 * desktop: Add button over a sidebar grouped Do / Check / Find / Ask), Cleanup active.
	 * A room walk on touch shows the decided amber "scans go to this task" strip.
	 */
	import type { Snippet } from 'svelte';
	import { House, Search, ScanLine, Plus, Brush, Menu, Handshake, Archive, Printer, MessageSquare, Settings, ArrowRightLeft, Layers, MapPin, ChevronLeft, Bluetooth } from 'lucide-svelte';
	import { cp, KIND } from './state.svelte';

	let { children }: { children: Snippet } = $props();

	const title = $derived.by(() => {
		if (cp.pushed && cp.focus) return cp.focus.kind === 'item' ? (cp.item(cp.focus.id)?.name ?? 'Item') : KIND[cp.problem(cp.focus.key)?.kind ?? 'vague'].one;
		if (cp.oneByOne) return 'One at a time';
		if (cp.kindOpen) return KIND[cp.kindOpen].label;
		if (cp.roomOpen && cp.variant === 'B') return cp.loc(cp.roomOpen)?.name ?? 'Room';
		if (cp.deskOpen) return 'At the desk';
		return 'Cleanup';
	});
	const canBack = $derived(cp.oneByOne || cp.pushed || !!cp.kindOpen || (cp.variant === 'B' && !!cp.roomOpen) || cp.deskOpen);
	function back() {
		if (cp.oneByOne) return cp.stopOneByOne();
		if (cp.pushed) cp.focus = null;
		else if (cp.kindOpen) cp.kindOpen = null;
		else if (cp.variant === 'B' && cp.roomOpen) {
			cp.roomOpen = null;
			cp.stopWalk();
		} else cp.deskOpen = false;
		cp.clearSel();
	}

	type Entry = { label: string; icon: typeof Plus; count?: string; warn?: boolean; on?: boolean };
	const groups: { title: string; items: Entry[] }[] = $derived([
		{ title: 'Do', items: [...(cp.touch ? [{ label: 'Move things', icon: ArrowRightLeft }, { label: 'Scan a shelf', icon: Layers }] : []), { label: 'Print tags', icon: Printer, count: `next ${cp.nextTag.toString().padStart(6, '0').replace(/(\d{3})(\d{3})/, '$1-$2')}` }] },
		{ title: 'Check', items: [{ label: 'Cleanup', icon: Brush, count: String(cp.total), on: true }, { label: 'Lent out', icon: Handshake, count: '4 · 2!', warn: true }, { label: 'Gone', icon: Archive, count: '23' }] },
		{ title: 'Find', items: [{ label: 'Search', icon: Search }, { label: 'Locations', icon: MapPin }] },
		{ title: 'Ask', items: [{ label: 'Chat', icon: MessageSquare }] },
	]);
</script>

<div class="min-h-dvh bg-neutral-950 {cp.flash === 'ok' ? 'ring-4 ring-inset ring-success-500/60' : cp.flash === 'warn' ? 'ring-4 ring-inset ring-error-500/60' : ''}">
	<aside class="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col gap-4 overflow-y-auto border-r border-neutral-800 bg-neutral-900 p-4 lg:flex">
		<span class="flex items-center gap-2 font-semibold text-neutral-100"><House size={18} /> Home</span>
		<span class="flex items-center justify-center gap-2 rounded-xl bg-primary-600 py-2.5 font-medium text-white"><Plus size={18} /> Add item</span>
		{#each groups as g (g.title)}
			<div>
				<div class="mb-1 px-2 text-xxs font-semibold uppercase tracking-widest text-neutral-500">{g.title}</div>
				{#each g.items as it (it.label)}
					<button
						class="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-body-sm {it.on ? 'bg-neutral-800 text-neutral-100' : 'text-neutral-300 hover:bg-neutral-800'}"
						onclick={() => {
							if (it.on) {
								cp.kindOpen = null;
								cp.roomOpen = null;
								cp.focus = null;
							}
						}}
					>
						<it.icon size={17} />
						<span class="flex-1">{it.label}</span>
						{#if it.count}<span class="text-caption {it.warn ? 'text-warning-400' : 'text-neutral-500'}">{it.count}</span>{/if}
					</button>
				{/each}
			</div>
		{/each}
		<div class="mt-auto border-t border-neutral-800 pt-2 text-body-sm text-neutral-400">
			<span class="flex items-center gap-3 px-2 py-2"><Settings size={17} /> Settings</span>
		</div>
	</aside>

	<header class="glass sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-neutral-800 px-2 lg:hidden">
		{#if canBack}
			<button class="flex min-h-touch min-w-touch items-center justify-center text-neutral-400" aria-label="Back" onclick={back}><ChevronLeft size={22} /></button>
		{:else}<span class="w-2"></span>{/if}
		<h1 class="flex-1 truncate text-h4 text-neutral-100">{title}</h1>
		{#if cp.touch}
			<span class="flex items-center gap-1 rounded-full border border-success-500/40 px-2 py-1 text-xxs text-success-400"><Bluetooth size={13} /> BLE</span>
		{/if}
		<span class="flex min-h-touch min-w-touch items-center justify-center rounded-full bg-primary-600 text-white"><Plus size={22} /></span>
	</header>

	{#if cp.walking}
		<div class="sticky top-14 z-30 flex items-center gap-2 bg-warning-500 px-3 py-1.5 text-caption font-medium text-black lg:top-0 lg:ml-60">
			<ScanLine size={15} />
			<span class="flex-1">Walking {cp.loc(cp.walking)?.name}: scans go to this task</span>
			<button class="rounded-full bg-black/80 px-2.5 py-0.5 text-white" onclick={() => cp.stopWalk()}>Done</button>
		</div>
	{/if}

	<main class="lg:pl-60 {cp.walking ? 'outline outline-2 -outline-offset-2 outline-warning-500/60' : ''}">
		<div class="px-4 pt-4 pb-40 lg:px-6 lg:py-5 lg:pb-10">{@render children()}</div>
	</main>

	<nav class="glass pb-safe fixed inset-x-0 bottom-0 z-50 border-t border-neutral-800 lg:hidden">
		<ul class="flex h-16 items-end justify-around px-2 pb-1">
			{#snippet tab(label: string, Icon: typeof House, on = false, badge?: string)}
				<li class="flex-1">
					<span class="relative flex flex-col items-center gap-0.5 py-1.5 text-caption {on ? 'text-primary-400' : 'text-neutral-400'}">
						<Icon size={22} />{label}
						{#if badge}<span class="absolute right-3 top-0 rounded-full bg-warning-500 px-1.5 text-xxs font-bold text-black">{badge}</span>{/if}
					</span>
				</li>
			{/snippet}
			{@render tab('Home', House)}
			{@render tab('Search', Search)}
			<li class="flex-1">
				<span class="mx-auto -mt-6 flex h-16 w-16 flex-col items-center justify-center rounded-full bg-primary-600 text-white shadow-lg ring-4 ring-neutral-950">
					{#if cp.touch}<ScanLine size={26} /><span class="text-xxs">Scan</span>{:else}<Plus size={26} /><span class="text-xxs">Add</span>{/if}
				</span>
			</li>
			{@render tab('Cleanup', Brush, true, String(cp.total))}
			{@render tab('More', Menu)}
		</ul>
	</nav>

	<div class="fixed bottom-20 left-1/2 z-[70] flex w-[min(94vw,28rem)] -translate-x-1/2 flex-col gap-1.5 lg:bottom-6">
		{#each cp.toasts as t (t.id)}
			<div class="flex items-center gap-2 rounded-xl border px-3 py-2 text-body-sm shadow-xl {t.tone === 'ok' ? 'border-success-500/40 bg-neutral-900 text-success-400' : t.tone === 'warn' ? 'border-warning-500/50 bg-neutral-900 text-warning-300' : 'border-neutral-700 bg-neutral-900 text-neutral-200'}">
				<span class="flex-1">{t.msg}</span>
				{#if t.open}<button class="rounded-full bg-neutral-700 px-2.5 py-0.5 text-neutral-100" onclick={() => { t.open?.(); cp.toasts = cp.toasts.filter((x) => x.id !== t.id); }}>Open</button>{/if}
				{#if t.undo}<button class="rounded-full bg-neutral-700 px-2.5 py-0.5 text-neutral-100" onclick={() => { t.undo?.(); cp.toasts = cp.toasts.filter((x) => x.id !== t.id); }}>Undo</button>{/if}
			</div>
		{/each}
	</div>
</div>
