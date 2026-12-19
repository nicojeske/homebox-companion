<script lang="ts">
	/**
	 * PROTOTYPE variant C, "Task hub".
	 * Phone: no tabs and no menu. Home IS the navigation (a hub of tasks); every other screen has a
	 * back-to-home header. A full-width Scan bar is docked at the bottom of every screen with the BLE
	 * state written into it, and Add is a + at its end. Desktop: sidebar grouped Do / Check / Find /
	 * Ask, the same grouping the phone hub uses.
	 */
	/* eslint-disable svelte/no-navigation-without-resolve */
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import {
		House,
		Search,
		ScanLine,
		Plus,
		Brush,
		Handshake,
		Archive,
		Printer,
		MessageSquare,
		Settings,
		ArrowRightLeft,
		Layers,
		MapPin,
		ChevronLeft,
	} from 'lucide-svelte';
	import { protoNav, h, isActive } from './state.svelte';
	import { cleanup, overdue, goneCount, lent } from './stubs';
	import BleDot from './BleDot.svelte';

	let { children }: { children: Snippet } = $props();
	const path = $derived(page.url.pathname);
	const atHome = $derived(path === '/prototype-home');

	type Entry = { href: string; label: string; icon: typeof Plus; count?: string; warn?: boolean };
	const groups: { title: string; items: Entry[] }[] = $derived([
		{
			title: 'Do',
			items: [
				{ href: '/prototype-home/add', label: 'Add one thing', icon: Plus },
				...(protoNav.touch
					? [
							{ href: '/relocate', label: 'Move things', icon: ArrowRightLeft },
							{ href: '/location', label: 'Scan a shelf', icon: Layers },
						]
					: []),
				{ href: '/prototype-home/print', label: 'Print tags', icon: Printer },
			],
		},
		{
			title: 'Check',
			items: [
				{ href: '/prototype-home/cleanup', label: 'Cleanup', icon: Brush, count: String(cleanup.total) },
				{ href: '/prototype-home/lent', label: 'Lent out', icon: Handshake, count: `${lent.length} · ${overdue}!`, warn: true },
				{ href: '/prototype-home/gone', label: 'Gone', icon: Archive, count: String(goneCount) },
			],
		},
		{
			title: 'Find',
			items: [
				{ href: '/browse', label: 'Search', icon: Search },
				{ href: '/prototype-home/locations', label: 'Locations', icon: MapPin },
			],
		},
		{ title: 'Ask', items: [{ href: '/chat', label: 'Chat', icon: MessageSquare }] },
	]);
</script>

<div class="min-h-dvh bg-neutral-950">
	<!-- Desktop grouped sidebar -->
	<aside class="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col gap-4 overflow-y-auto border-r border-neutral-800 bg-neutral-900 p-4 lg:flex">
		<a href={h('/prototype-home')} class="flex items-center gap-2 font-semibold text-neutral-100 {atHome ? '' : 'opacity-80'}">
			<House size={18} /> Today
		</a>
		{#each groups as g (g.title)}
			<div>
				<div class="mb-1 px-2 text-xxs font-semibold uppercase tracking-widest text-neutral-500">{g.title}</div>
				{#each g.items as it (it.href)}
					<a
						href={h(it.href)}
						class="flex items-center gap-3 rounded-lg px-2 py-2 text-body-sm {isActive(path, it.href)
							? 'bg-primary-500/15 text-primary-300'
							: 'text-neutral-300 hover:bg-neutral-800'}"
					>
						<it.icon size={17} />
						<span class="flex-1">{it.label}</span>
						{#if it.count}<span class="text-caption {it.warn ? 'text-warning-400' : 'text-neutral-500'}">{it.count}</span>{/if}
					</a>
				{/each}
			</div>
		{/each}
		<a href={h('/settings')} class="mt-auto flex items-center gap-3 px-2 py-2 text-body-sm text-neutral-400"><Settings size={17} /> Settings</a>
	</aside>

	<!-- Phone header: only a back link off-home -->
	<header class="glass sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-neutral-800 px-2 lg:hidden">
		{#if atHome}
			<span class="flex-1 px-2 text-h4 text-neutral-100">Homebox</span>
			<a href={h('/settings')} class="flex min-h-touch min-w-touch items-center justify-center text-neutral-400" aria-label="Settings"
				><Settings size={20} /></a
			>
		{:else}
			<a href={h('/prototype-home')} class="flex min-h-touch items-center gap-1 px-2 text-neutral-300"><ChevronLeft size={20} /> Home</a>
			<span class="flex-1"></span>
		{/if}
	</header>

	<main class="lg:pl-64">
		<div class="mx-auto max-w-5xl px-4 py-6 pb-32 lg:pb-8">{@render children()}</div>
	</main>

	<!-- Docked Scan bar (touch) / Add bar (mouse, phone width) -->
	<div class="glass pb-safe fixed inset-x-0 bottom-0 z-50 border-t border-neutral-800 p-3 lg:hidden">
		<div class="flex gap-2">
			{#if protoNav.touch}
				<button
					onclick={() => (protoNav.scanOpen = true)}
					class="flex flex-1 items-center gap-3 rounded-2xl bg-primary-600 px-4 py-3 text-left text-white"
				>
					<ScanLine size={24} />
					<span class="flex-1">
						<span class="block font-medium">Scan anything</span>
						<span class="block text-caption text-primary-100/80"
							>{protoNav.ble === 'on' ? 'BCST-47 ready · or camera' : 'Camera · scanner not connected'}</span
						>
					</span>
				</button>
				<BleDot />
			{/if}
			<a
				href={h('/prototype-home/add')}
				aria-label="Add"
				class="flex items-center justify-center gap-2 rounded-2xl bg-neutral-800 px-4 text-neutral-100 {protoNav.touch ? '' : 'flex-1 py-3'}"
				><Plus size={22} />{#if !protoNav.touch}Add one thing{/if}</a
			>
		</div>
	</div>
</div>
