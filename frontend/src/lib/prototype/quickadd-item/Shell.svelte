<script lang="ts">
	/**
	 * PROTOTYPE: the shell decided in "What do navigation and the home screen look like?":
	 * phone = nav variant A (header with BLE + Add, bottom tabs with centre Scan),
	 * desktop = nav variant C (Add button over a sidebar grouped Do / Check / Find / Ask).
	 */
	/* eslint-disable svelte/no-navigation-without-resolve */
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { House, Search, ScanLine, Plus, Brush, Menu, Handshake, Archive, Printer, MessageSquare, Settings, ArrowRightLeft, Layers, MapPin, ChevronLeft } from 'lucide-svelte';
	import { qa } from './state.svelte';
	import { protoNav } from '$lib/prototype/nav-home/state.svelte';
	import BleDot from '$lib/prototype/nav-home/BleDot.svelte';

	let { children }: { children: Snippet } = $props();
	const path = $derived(page.url.pathname);
	const v = $derived(qa.variant);
	const title = $derived(path.endsWith('/add') ? (qa.saved ? 'Saved' : 'Add item') : 'Item');
	// keep BleDot (nav-home component) in step with this prototype's device toggle
	$effect(() => {
		protoNav.device = qa.device;
	});

	type Entry = { href: string; label: string; icon: typeof Plus; count?: string; warn?: boolean };
	const groups: { title: string; items: Entry[] }[] = $derived([
		{
			title: 'Do',
			items: [
				...(qa.touch ? [{ href: '/relocate', label: 'Move things', icon: ArrowRightLeft }, { href: '/location', label: 'Scan a shelf', icon: Layers }] : []),
				{ href: '#', label: 'Print tags', icon: Printer, count: `next 001-${qa.nextTag}` },
			],
		},
		{
			title: 'Check',
			items: [
				{ href: '#', label: 'Cleanup', icon: Brush, count: '37' },
				{ href: '#', label: 'Lent out', icon: Handshake, count: '4 · 2!', warn: true },
				{ href: '#', label: 'Gone', icon: Archive, count: '23' },
			],
		},
		{ title: 'Find', items: [{ href: '/browse', label: 'Search', icon: Search }, { href: '#', label: 'Locations', icon: MapPin }] },
		{ title: 'Ask', items: [{ href: '/chat', label: 'Chat', icon: MessageSquare }] },
	]);
</script>

<div class="min-h-dvh bg-neutral-950">
	<aside class="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col gap-4 overflow-y-auto border-r border-neutral-800 bg-neutral-900 p-4 lg:flex">
		<a href="/prototype-home?variant=A" class="flex items-center gap-2 font-semibold text-neutral-100"><House size={18} /> Home</a>
		<a href="/prototype-qa/add?variant={v}" class="flex items-center justify-center gap-2 rounded-xl py-2.5 font-medium text-white {path.endsWith('/add') ? 'bg-primary-500' : 'bg-primary-600 hover:bg-primary-500'}"><Plus size={18} /> Add item</a>
		{#each groups as g (g.title)}
			<div>
				<div class="mb-1 px-2 text-xxs font-semibold uppercase tracking-widest text-neutral-500">{g.title}</div>
				{#each g.items as it (it.label)}
					<a href={it.href} class="flex items-center gap-3 rounded-lg px-2 py-2 text-body-sm text-neutral-300 hover:bg-neutral-800">
						<it.icon size={17} />
						<span class="flex-1">{it.label}</span>
						{#if it.count}<span class="text-caption {it.warn ? 'text-warning-400' : 'text-neutral-500'}">{it.count}</span>{/if}
					</a>
				{/each}
			</div>
		{/each}
		<div class="mt-auto border-t border-neutral-800 pt-2">
			<a href="/settings" class="flex items-center gap-3 px-2 py-2 text-body-sm text-neutral-400"><Settings size={17} /> Settings</a>
			<div class="flex items-center gap-2 px-2 text-caption text-neutral-500"><Printer size={14} /> M110 · next tag 001-{qa.nextTag}</div>
		</div>
	</aside>

	<header class="glass sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-neutral-800 px-2 lg:hidden">
		<a href="/prototype-home?variant=A" class="flex min-h-touch min-w-touch items-center justify-center text-neutral-400" aria-label="Back"><ChevronLeft size={22} /></a>
		<h1 class="flex-1 text-h4 text-neutral-100">{title}</h1>
		<BleDot />
		{#if !path.endsWith('/add')}
			<a href="/prototype-qa/add?variant={v}" aria-label="Add item" class="flex min-h-touch min-w-touch items-center justify-center rounded-full bg-primary-600 text-white"><Plus size={22} /></a>
		{/if}
	</header>

	<main class="lg:pl-64">
		<div class="mx-auto max-w-5xl px-4 pt-12 pb-40 lg:py-5 lg:pb-10">{@render children()}</div>
	</main>

	<nav class="glass pb-safe fixed inset-x-0 bottom-0 z-50 border-t border-neutral-800 lg:hidden">
		<ul class="flex h-16 items-end justify-around px-2 pb-1">
			{#snippet tab(label: string, Icon: typeof House, badge?: string)}
				<li class="flex-1">
					<span class="relative flex flex-col items-center gap-0.5 py-1.5 text-caption text-neutral-400">
						<Icon size={22} />{label}
						{#if badge}<span class="absolute right-3 top-0 rounded-full bg-warning-500 px-1.5 text-xxs font-bold text-black">{badge}</span>{/if}
					</span>
				</li>
			{/snippet}
			{@render tab('Home', House)}
			{@render tab('Search', Search)}
			<li class="flex-1">
				<span class="mx-auto -mt-6 flex h-16 w-16 flex-col items-center justify-center rounded-full bg-primary-600 text-white shadow-lg ring-4 ring-neutral-950">
					{#if qa.touch}<ScanLine size={26} /><span class="text-xxs">Scan</span>{:else}<Plus size={26} /><span class="text-xxs">Add</span>{/if}
				</span>
			</li>
			{@render tab('Cleanup', Brush, '37')}
			{@render tab('More', Menu)}
		</ul>
	</nav>
</div>
