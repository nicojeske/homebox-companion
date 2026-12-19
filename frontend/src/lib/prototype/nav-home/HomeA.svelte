<script lang="ts">
	// PROTOTYPE home A, "Dashboard": search on top, a Needs-attention row with counts, shortcuts,
	// then recent items and places. Desktop: the same blocks on a two-column grid.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { Search, Brush, Handshake, ArrowRightLeft, Layers, Printer, PenLine, ImageOff, ChevronRight } from 'lucide-svelte';
	import { protoNav, h } from './state.svelte';
	import { cleanup, overdue, lent, recentItems, recentLocations, draft, tags } from './stubs';
</script>

<div class="flex flex-col gap-6">
	<a href={h('/browse')} class="flex h-12 items-center gap-3 rounded-2xl border border-neutral-700 bg-neutral-900 px-4 text-neutral-500">
		<Search size={18} /> Search items, places, tag numbers…
	</a>

	<a href={h('/prototype-home/add')} class="flex items-center gap-3 rounded-2xl border border-primary-500/30 bg-primary-500/10 p-3 text-body-sm">
		<PenLine size={18} class="text-primary-400" />
		<span class="flex-1 text-neutral-200">Resume draft: <b>{draft.name}</b> · {draft.photos} photos</span>
		<ChevronRight size={18} class="text-neutral-500" />
	</a>

	<div class="grid gap-6 lg:grid-cols-2">
		<section>
			<h2 class="mb-2 text-caption font-semibold uppercase tracking-wider text-neutral-500">Needs attention</h2>
			<div class="grid grid-cols-2 gap-3">
				<a href={h('/prototype-home/cleanup')} class="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
					<Brush size={20} class="mb-2 text-primary-400" />
					<div class="text-h2 text-neutral-100">{cleanup.total}</div>
					<div class="text-caption text-neutral-400">Cleanup problems</div>
					<div class="mt-1 text-xxs text-neutral-500">Garage {cleanup.rooms[0].n} · Office {cleanup.rooms[2].n} · …</div>
				</a>
				<a href={h('/prototype-home/lent')} class="rounded-2xl border border-warning-500/30 bg-warning-500/5 p-4">
					<Handshake size={20} class="mb-2 text-warning-400" />
					<div class="text-h2 text-neutral-100">{overdue}<span class="text-body text-neutral-500"> / {lent.length}</span></div>
					<div class="text-caption text-neutral-400">Loans overdue</div>
					<div class="mt-1 text-xxs text-warning-400">{lent[0].item} → {lent[0].borrower}</div>
				</a>
			</div>

			<h2 class="mb-2 mt-6 text-caption font-semibold uppercase tracking-wider text-neutral-500">Shortcuts</h2>
			<div class="flex flex-wrap gap-2">
				{#if protoNav.touch}
					<a href={h('/relocate')} class="flex items-center gap-2 rounded-full border border-neutral-700 px-4 py-2 text-body-sm text-neutral-200"><ArrowRightLeft size={16} /> Move things</a>
					<a href={h('/location')} class="flex items-center gap-2 rounded-full border border-neutral-700 px-4 py-2 text-body-sm text-neutral-200"><Layers size={16} /> Scan a shelf</a>
				{/if}
				<a href={h('/prototype-home/print')} class="flex items-center gap-2 rounded-full border border-neutral-700 px-4 py-2 text-body-sm text-neutral-200"><Printer size={16} /> Print tags · next {tags.next}</a>
			</div>
		</section>

		<section>
			<h2 class="mb-2 text-caption font-semibold uppercase tracking-wider text-neutral-500">Recently added</h2>
			<ul class="divide-y divide-neutral-800 rounded-2xl border border-neutral-800 bg-neutral-900">
				{#each recentItems as it (it.tag)}
					<li class="flex items-center gap-3 p-3">
						<div class="flex h-10 w-10 items-center justify-center rounded-lg bg-neutral-800 text-neutral-600">
							{#if !it.photo}<ImageOff size={16} />{/if}
						</div>
						<div class="min-w-0 flex-1">
							<div class="truncate text-body-sm text-neutral-100">{it.name}</div>
							<div class="truncate text-caption text-neutral-500">{it.path}</div>
						</div>
						<span class="font-mono text-caption text-neutral-500">{it.tag}</span>
					</li>
				{/each}
			</ul>
			<h2 class="mb-2 mt-6 text-caption font-semibold uppercase tracking-wider text-neutral-500">Recent places</h2>
			<div class="flex gap-2 overflow-x-auto">
				{#each recentLocations as l (l.name)}
					<a href={h('/prototype-home/locations')} class="shrink-0 rounded-xl border border-neutral-800 bg-neutral-900 px-4 py-2">
						<div class="text-body-sm text-neutral-200">{l.name}</div>
						<div class="text-caption text-neutral-500">{l.path} · {l.items}</div>
					</a>
				{/each}
			</div>
		</section>
	</div>
</div>
