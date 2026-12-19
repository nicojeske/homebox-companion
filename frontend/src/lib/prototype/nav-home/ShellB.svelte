<script lang="ts">
	/**
	 * PROTOTYPE variant B, "Search bar is the app".
	 * Phone: no tab bar. A persistent search field on top of every screen (typing an asset ID or EAN
	 * applies the scan rule), a menu button opening a drawer with everything else, and a floating
	 * Scan | Add pill at thumb height. Desktop: slim icon rail + the same search field across the top.
	 */
	/* eslint-disable svelte/no-navigation-without-resolve */
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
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
	} from 'lucide-svelte';
	import { protoNav, h, isActive } from './state.svelte';
	import { cleanup, overdue, goneCount, tags } from './stubs';
	import BleDot from './BleDot.svelte';

	let { children }: { children: Snippet } = $props();
	const path = $derived(page.url.pathname);
	let q = $state('');

	const items = $derived([
		{ href: '/prototype-home', label: 'Home', icon: House },
		{ href: '/prototype-home/cleanup', label: 'Cleanup', icon: Brush, count: String(cleanup.total) },
		{ href: '/prototype-home/lent', label: 'Lent out', icon: Handshake, count: `${overdue} overdue`, warn: true },
		{ href: '/prototype-home/gone', label: 'Gone', icon: Archive, count: String(goneCount) },
		{ href: '/prototype-home/locations', label: 'Locations', icon: MapPin },
		{ href: '/prototype-home/print', label: 'Print tags', icon: Printer, count: tags.next },
		...(protoNav.touch
			? [
					{ href: '/relocate', label: 'Move things', icon: ArrowRightLeft },
					{ href: '/location', label: 'Scan a shelf', icon: Layers },
				]
			: []),
		{ href: '/chat', label: 'Chat', icon: MessageSquare },
		{ href: '/settings', label: 'Settings', icon: Settings },
	]);

	function submit(e: Event) {
		e.preventDefault();
		goto(h('/browse'));
	}
</script>

{#snippet omnibox(big: boolean)}
	<form onsubmit={submit} class="flex flex-1 items-center gap-2 rounded-full border border-neutral-700 bg-neutral-900 px-4 {big ? 'h-12' : 'h-11'}">
		<Search size={18} class="text-neutral-500" />
		<input
			bind:value={q}
			placeholder="Search, or type a tag number / barcode"
			class="min-w-0 flex-1 bg-transparent text-body-sm text-neutral-100 outline-none placeholder:text-neutral-500"
		/>
		<kbd class="hidden rounded border border-neutral-700 px-1.5 text-caption text-neutral-500 lg:block">/</kbd>
	</form>
{/snippet}

<div class="min-h-dvh bg-neutral-950">
	<!-- Desktop icon rail -->
	<aside class="fixed inset-y-0 left-0 z-40 hidden w-[4.5rem] flex-col items-center gap-1 border-r border-neutral-800 bg-neutral-900 py-3 lg:flex">
		<span class="mb-3 h-8 w-8 rounded-xl bg-primary-500"></span>
		{#each items as it (it.href)}
			<a
				href={h(it.href)}
				title={it.label + (it.count ? ` (${it.count})` : '')}
				class="relative flex h-12 w-12 flex-col items-center justify-center rounded-xl text-xxs {isActive(path, it.href)
					? 'bg-primary-500/15 text-primary-300'
					: 'text-neutral-400 hover:bg-neutral-800'}"
			>
				<it.icon size={20} />
				<span class="mt-0.5 max-w-full truncate">{it.label.split(' ')[0]}</span>
				{#if it.warn}<span class="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-warning-500"></span>{/if}
			</a>
		{/each}
	</aside>

	<!-- Top bar (both layouts) -->
	<header class="glass sticky top-0 z-40 flex items-center gap-2 border-b border-neutral-800 px-3 py-2 lg:ml-[4.5rem] lg:px-6">
		<button
			class="flex min-h-touch min-w-touch items-center justify-center rounded-full text-neutral-300 lg:hidden"
			onclick={() => (protoNav.menuOpen = true)}
			aria-label="Menu"
		>
			<Menu size={22} />
			{#if overdue}<span class="absolute ml-5 mt-[-1rem] h-2 w-2 rounded-full bg-warning-500"></span>{/if}
		</button>
		{@render omnibox(false)}
		<BleDot />
		<a href={h('/prototype-home/add')} class="hidden items-center gap-2 rounded-full bg-primary-600 px-4 py-2.5 text-body-sm font-medium text-white lg:flex"
			><Plus size={18} /> Add</a
		>
	</header>

	<main class="lg:pl-[4.5rem]">
		<div class="mx-auto max-w-5xl px-4 py-6 pb-32 lg:pb-8">{@render children()}</div>
	</main>

	<!-- Phone floating Scan | Add pill -->
	<div class="pb-safe fixed inset-x-0 bottom-5 z-50 flex justify-center lg:hidden">
		<div class="flex overflow-hidden rounded-full bg-primary-600 text-white shadow-2xl shadow-black/60">
			{#if protoNav.touch}
				<button onclick={() => (protoNav.scanOpen = true)} class="flex items-center gap-2 px-7 py-4 font-medium">
					<ScanLine size={22} /> Scan
				</button>
				<span class="my-3 w-px bg-white/30"></span>
			{/if}
			<a href={h('/prototype-home/add')} class="flex items-center gap-2 px-7 py-4 font-medium"><Plus size={22} /> Add</a>
		</div>
	</div>

	<!-- Phone drawer -->
	{#if protoNav.menuOpen}
		<button class="fixed inset-0 z-[60] bg-black/60 lg:hidden" aria-label="Close" onclick={() => (protoNav.menuOpen = false)}></button>
		<nav class="fixed inset-y-0 left-0 z-[61] flex w-72 flex-col gap-1 border-r border-neutral-700 bg-neutral-900 p-3 pt-6 lg:hidden">
			<div class="mb-3 flex items-center gap-2 px-2 font-semibold text-neutral-100">
				<span class="h-6 w-6 rounded-lg bg-primary-500"></span> Homebox Companion
			</div>
			{#each items as it (it.href)}
				<a
					href={h(it.href)}
					onclick={() => (protoNav.menuOpen = false)}
					class="flex items-center gap-3 rounded-xl px-3 py-3 {isActive(path, it.href)
						? 'bg-primary-500/15 text-primary-300'
						: 'text-neutral-200'}"
				>
					<it.icon size={20} class="text-neutral-400" />
					<span class="flex-1">{it.label}</span>
					{#if it.count}<span class="text-caption {it.warn ? 'text-warning-400' : 'text-neutral-500'}">{it.count}</span>{/if}
				</a>
			{/each}
		</nav>
	{/if}
</div>
