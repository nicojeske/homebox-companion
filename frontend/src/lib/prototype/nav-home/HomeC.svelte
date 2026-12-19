<script lang="ts">
	// PROTOTYPE home C, "Task hub / Today". Phone: home is the menu: a Today strip, then big tiles
	// grouped Do / Check / Find / Ask. Desktop (sidebar already holds the groups): a Today feed.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { Plus, ArrowRightLeft, Layers, Printer, Brush, Handshake, Archive, Search, MapPin, MessageSquare, PenLine, RotateCcw } from 'lucide-svelte';
	import { protoNav, h } from './state.svelte';
	import { cleanup, overdue, lent, goneCount, draft, tags } from './stubs';
</script>

{#snippet tile(href: string, label: string, Icon: typeof Plus, meta = '', warn = false)}
	<a href={h(href)} class="flex flex-col gap-2 rounded-2xl border p-4 {warn ? 'border-warning-500/30 bg-warning-500/5' : 'border-neutral-800 bg-neutral-900'}">
		<Icon size={22} class={warn ? 'text-warning-400' : 'text-primary-400'} />
		<span class="font-medium text-neutral-100">{label}</span>
		{#if meta}<span class="text-caption {warn ? 'text-warning-400' : 'text-neutral-500'}">{meta}</span>{/if}
	</a>
{/snippet}

<!-- Today: shared by phone (top strip) and desktop (main content) -->
<section class="mb-6 flex flex-col gap-3">
	<h2 class="text-h3 text-neutral-100">Today</h2>
	<a href={h('/prototype-home/add')} class="flex items-center gap-3 rounded-2xl border border-primary-500/30 bg-primary-500/10 p-3 text-body-sm text-neutral-200">
		<PenLine size={18} class="text-primary-400" /> <span class="flex-1">Finish <b>{draft.name}</b> ({draft.location})</span>
	</a>
	{#each lent.filter((l) => l.overdue) as l (l.item)}
		<div class="flex items-center gap-3 rounded-2xl border border-warning-500/30 bg-warning-500/5 p-3 text-body-sm">
			<Handshake size={18} class="text-warning-400" />
			<span class="flex-1 text-neutral-200"><b>{l.item}</b> with {l.borrower}, due {l.due}</span>
			<button class="rounded-full border border-neutral-700 px-3 py-1 text-caption text-neutral-200">Returned</button>
		</div>
	{/each}
	<div class="hidden rounded-2xl border border-neutral-800 bg-neutral-900 p-4 lg:block">
		<div class="mb-3 flex items-center justify-between">
			<span class="font-medium text-neutral-100">Cleanup by room</span>
			<a href={h('/prototype-home/cleanup')} class="text-caption text-primary-400">Open Cleanup</a>
		</div>
		{#each cleanup.rooms as r (r.room)}
			<div class="mb-2 flex items-center gap-3 text-body-sm">
				<span class="w-24 text-neutral-300">{r.room}</span>
				<div class="h-2 flex-1 rounded-full bg-neutral-800"><div class="h-2 rounded-full bg-primary-500" style="width:{(r.n / 14) * 100}%"></div></div>
				<span class="w-6 text-right text-neutral-500">{r.n}</span>
			</div>
		{/each}
	</div>
	<div class="hidden items-center gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-3 text-body-sm lg:flex">
		<Printer size={18} class="text-neutral-400" />
		<span class="flex-1 text-neutral-300">Last print {tags.lastPrint} · next tag {tags.next} · {tags.unusedPrinted} unused tags on hand</span>
		<button class="flex items-center gap-1 rounded-full border border-neutral-700 px-3 py-1 text-caption text-neutral-200"><RotateCcw size={12} /> Reprint last</button>
	</div>
</section>

<!-- Phone hub -->
<div class="flex flex-col gap-5 lg:hidden">
	<div>
		<div class="mb-2 text-xxs font-semibold uppercase tracking-widest text-neutral-500">Do</div>
		<div class="grid grid-cols-2 gap-3">
			{@render tile('/prototype-home/add', 'Add one thing', Plus)}
			{#if protoNav.touch}
				{@render tile('/relocate', 'Move things', ArrowRightLeft)}
				{@render tile('/location', 'Scan a shelf', Layers)}
			{/if}
			{@render tile('/prototype-home/print', 'Print tags', Printer, `next ${tags.next}`)}
		</div>
	</div>
	<div>
		<div class="mb-2 text-xxs font-semibold uppercase tracking-widest text-neutral-500">Check</div>
		<div class="grid grid-cols-3 gap-3">
			{@render tile('/prototype-home/cleanup', 'Cleanup', Brush, `${cleanup.total} problems`)}
			{@render tile('/prototype-home/lent', 'Lent out', Handshake, `${overdue} overdue`, true)}
			{@render tile('/prototype-home/gone', 'Gone', Archive, String(goneCount))}
		</div>
	</div>
	<div>
		<div class="mb-2 text-xxs font-semibold uppercase tracking-widest text-neutral-500">Find · Ask</div>
		<div class="grid grid-cols-3 gap-3">
			{@render tile('/browse', 'Search', Search)}
			{@render tile('/prototype-home/locations', 'Locations', MapPin)}
			{@render tile('/chat', 'Chat', MessageSquare)}
		</div>
	</div>
</div>
