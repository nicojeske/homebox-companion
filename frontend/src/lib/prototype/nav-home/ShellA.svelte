<script lang="ts">
	/**
	 * PROTOTYPE variant A, "Tabs + centre Scan".
	 * Phone: bottom tab bar Home · Search · [Scan] · Cleanup · More, with a raised Scan button in the
	 * middle (Add takes that slot on mouse devices). Header carries the page title, BLE and +Add.
	 * Lent out / Gone / Print tags / Chat / Settings sit in the More sheet.
	 * Desktop: full labelled sidebar with every destination and its count.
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
		Menu,
		Handshake,
		Archive,
		Printer,
		MessageSquare,
		Settings,
		ArrowRightLeft,
		Layers,
		MapPin,
		X,
	} from 'lucide-svelte';
	import { protoNav, h, isActive } from './state.svelte';
	import { cleanup, overdue, lent, goneCount, tags } from './stubs';
	import BleDot from './BleDot.svelte';

	let { children }: { children: Snippet } = $props();
	const path = $derived(page.url.pathname);

	const titles: Record<string, string> = {
		'/prototype-home': 'Home',
		'/browse': 'Search',
		'/chat': 'Chat',
		'/settings': 'Settings',
		'/relocate': 'Move',
		'/prototype-home/cleanup': 'Cleanup',
		'/prototype-home/lent': 'Lent out',
		'/prototype-home/gone': 'Gone',
		'/prototype-home/print': 'Print tags',
		'/prototype-home/add': 'Add',
		'/prototype-home/locations': 'Locations',
	};
	const title = $derived(titles[path] ?? 'Homebox');

	const side = [
		{ href: '/prototype-home', label: 'Home', icon: House },
		{ href: '/browse', label: 'Search', icon: Search },
		{ href: '/prototype-home/locations', label: 'Locations', icon: MapPin },
		{ href: '/prototype-home/cleanup', label: 'Cleanup', icon: Brush, count: String(cleanup.total) },
		{ href: '/prototype-home/lent', label: 'Lent out', icon: Handshake, count: `${overdue} overdue`, warn: true },
		{ href: '/prototype-home/gone', label: 'Gone', icon: Archive, count: String(goneCount) },
		{ href: '/prototype-home/print', label: 'Print tags', icon: Printer },
	];
</script>

<div class="min-h-dvh bg-neutral-950">
	<!-- Desktop sidebar -->
	<aside
		class="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col gap-1 border-r border-neutral-800 bg-neutral-900 p-3 lg:flex"
	>
		<div class="mb-3 flex items-center gap-2 px-2 py-2 font-semibold text-neutral-100">
			<span class="h-6 w-6 rounded-lg bg-primary-500"></span> Homebox Companion
		</div>
		<a
			href={h('/prototype-home/add')}
			class="mb-2 flex items-center justify-center gap-2 rounded-xl bg-primary-600 py-2.5 font-medium text-white hover:bg-primary-500"
			><Plus size={18} /> Add item</a
		>
		{#if protoNav.touch}
			<button
				onclick={() => (protoNav.scanOpen = true)}
				class="mb-2 flex items-center justify-center gap-2 rounded-xl border border-neutral-700 py-2.5 text-neutral-200"
				><ScanLine size={18} /> Scan</button
			>
		{/if}
		{#each side as s (s.href)}
			<a
				href={h(s.href)}
				class="flex items-center gap-3 rounded-lg px-3 py-2 text-body-sm {isActive(path, s.href)
					? 'bg-primary-500/15 text-primary-300'
					: 'text-neutral-300 hover:bg-neutral-800'}"
			>
				<s.icon size={18} />
				<span class="flex-1">{s.label}</span>
				{#if s.count}
					<span
						class="rounded-full px-2 text-caption {s.warn
							? 'bg-warning-500/20 text-warning-400'
							: 'bg-neutral-800 text-neutral-400'}">{s.count}</span
					>
				{/if}
			</a>
		{/each}
		<div class="mt-auto flex flex-col gap-1 border-t border-neutral-800 pt-2">
			<a href={h('/chat')} class="flex items-center gap-3 rounded-lg px-3 py-2 text-body-sm text-neutral-400 hover:bg-neutral-800"
				><MessageSquare size={18} /> Chat</a
			>
			<a href={h('/settings')} class="flex items-center gap-3 rounded-lg px-3 py-2 text-body-sm text-neutral-400 hover:bg-neutral-800"
				><Settings size={18} /> Settings</a
			>
			<div class="flex items-center gap-2 px-3 pt-1 text-caption text-neutral-500">
				<Printer size={14} /> M110 · next tag {tags.next}
			</div>
			{#if protoNav.touch}<div class="px-2 pt-1"><BleDot label /></div>{/if}
		</div>
	</aside>

	<!-- Phone header -->
	<header
		class="glass sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-neutral-800 px-4 lg:hidden"
	>
		<h1 class="flex-1 text-h4 text-neutral-100">{title}</h1>
		<BleDot />
		<a
			href={h('/prototype-home/add')}
			aria-label="Add item"
			class="flex min-h-touch min-w-touch items-center justify-center rounded-full bg-primary-600 text-white"
			><Plus size={22} /></a
		>
	</header>

	<main class="lg:pl-64">
		<div class="mx-auto max-w-5xl px-4 py-6 pb-32 lg:pb-8">{@render children()}</div>
	</main>

	<!-- Phone tab bar -->
	<nav class="glass pb-safe fixed inset-x-0 bottom-0 z-50 border-t border-neutral-800 lg:hidden">
		<ul class="flex h-16 items-end justify-around px-2 pb-1">
			{#snippet tab(href: string, label: string, Icon: typeof House, badge?: string)}
				<li class="flex-1">
					<a
						href={h(href)}
						class="relative flex flex-col items-center gap-0.5 py-1.5 text-caption {isActive(path, href)
							? 'text-primary-400'
							: 'text-neutral-400'}"
					>
						<Icon size={22} />
						{label}
						{#if badge}
							<span class="absolute right-3 top-0 rounded-full bg-warning-500 px-1.5 text-xxs font-bold text-black"
								>{badge}</span
							>
						{/if}
					</a>
				</li>
			{/snippet}
			{@render tab('/prototype-home', 'Home', House)}
			{@render tab('/browse', 'Search', Search)}
			<li class="flex-1">
				{#if protoNav.touch}
					<button
						onclick={() => (protoNav.scanOpen = true)}
						class="mx-auto -mt-6 flex h-16 w-16 flex-col items-center justify-center rounded-full bg-primary-600 text-white shadow-lg shadow-primary-900/60 ring-4 ring-neutral-950"
						aria-label="Scan"
					>
						<ScanLine size={26} />
						<span class="text-xxs">Scan</span>
					</button>
				{:else}
					<a
						href={h('/prototype-home/add')}
						class="mx-auto -mt-6 flex h-16 w-16 flex-col items-center justify-center rounded-full bg-primary-600 text-white ring-4 ring-neutral-950"
						><Plus size={26} /><span class="text-xxs">Add</span></a
					>
				{/if}
			</li>
			{@render tab('/prototype-home/cleanup', 'Cleanup', Brush, String(cleanup.total))}
			<li class="flex-1">
				<button
					onclick={() => (protoNav.menuOpen = true)}
					class="relative flex w-full flex-col items-center gap-0.5 py-1.5 text-caption text-neutral-400"
				>
					<Menu size={22} /> More
					{#if overdue}<span class="absolute right-4 top-1 h-2 w-2 rounded-full bg-warning-500"></span>{/if}
				</button>
			</li>
		</ul>
	</nav>

	<!-- More sheet -->
	{#if protoNav.menuOpen}
		<button class="fixed inset-0 z-[60] bg-black/60 lg:hidden" aria-label="Close" onclick={() => (protoNav.menuOpen = false)}></button>
		<div class="fixed inset-x-0 bottom-0 z-[61] rounded-t-3xl border-t border-neutral-700 bg-neutral-900 p-4 pb-10 lg:hidden">
			<div class="mb-2 flex items-center justify-between">
				<span class="text-h4 text-neutral-100">More</span>
				<button onclick={() => (protoNav.menuOpen = false)} class="p-2 text-neutral-400" aria-label="Close"><X size={20} /></button>
			</div>
			{#snippet row(href: string, label: string, Icon: typeof House, meta = '', warn = false)}
				<a
					{href}
					onclick={() => (protoNav.menuOpen = false)}
					class="flex items-center gap-3 rounded-xl px-3 py-3 text-neutral-200 hover:bg-neutral-800"
				>
					<Icon size={20} class="text-neutral-400" />
					<span class="flex-1">{label}</span>
					{#if meta}<span class="text-caption {warn ? 'text-warning-400' : 'text-neutral-500'}">{meta}</span>{/if}
				</a>
			{/snippet}
			{#if protoNav.touch}
				{@render row(h('/relocate'), 'Move things', ArrowRightLeft)}
				{@render row(h('/location'), 'Scan a shelf (onboarding)', Layers)}
			{/if}
			{@render row(h('/prototype-home/lent'), 'Lent out', Handshake, `${lent.length} · ${overdue} overdue`, true)}
			{@render row(h('/prototype-home/gone'), 'Gone', Archive, String(goneCount))}
			{@render row(h('/prototype-home/locations'), 'Locations', MapPin)}
			{@render row(h('/prototype-home/print'), 'Print tags', Printer, `next ${tags.next}`)}
			{@render row(h('/chat'), 'Chat', MessageSquare)}
			{@render row(h('/settings'), 'Settings (incl. printer)', Settings)}
		</div>
	{/if}
</div>
