<script lang="ts">
	// PROTOTYPE home B, "Recent": the search bar (in the shell) does the navigating, so home is
	// just a one-line attention strip and what you touched lately. Desktop: list-and-detail.
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { ImageOff, Clock, Tag, MapPin } from 'lucide-svelte';
	import { h } from './state.svelte';
	import { cleanup, overdue, recentItems, draft } from './stubs';
	let selected = $state(0);
	const sel = $derived(recentItems[selected]);
	const searches = ['drill', 'HDMI', 'Lent out', 'garage no photo'];
</script>

<div class="flex flex-col gap-5">
	<div class="flex flex-wrap gap-2 text-body-sm">
		<a href={h('/prototype-home/lent')} class="rounded-full bg-warning-500/15 px-3 py-1.5 text-warning-400">{overdue} loans overdue</a>
		<a href={h('/prototype-home/cleanup')} class="rounded-full bg-neutral-800 px-3 py-1.5 text-neutral-300">{cleanup.total} to clean up</a>
		<a href={h('/prototype-home/add')} class="rounded-full bg-primary-500/15 px-3 py-1.5 text-primary-300">Draft: {draft.name}</a>
	</div>

	<div>
		<div class="mb-2 flex items-center gap-2 text-caption text-neutral-500"><Clock size={14} /> Recent searches</div>
		<div class="flex flex-wrap gap-2">
			{#each searches as s (s)}
				<a href={h('/browse')} class="rounded-lg border border-neutral-800 px-3 py-1.5 text-body-sm text-neutral-300">{s}</a>
			{/each}
		</div>
	</div>

	<div class="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-6">
		<div>
			<div class="mb-2 text-caption text-neutral-500">Recently viewed and added</div>
			<ul class="flex flex-col">
				{#each recentItems as it, i (it.tag)}
					<li>
						<button
							onclick={() => (selected = i)}
							class="flex w-full items-center gap-3 rounded-xl p-2.5 text-left {selected === i ? 'lg:bg-neutral-800' : ''}"
						>
							<div class="flex h-12 w-12 items-center justify-center rounded-lg bg-neutral-800 text-neutral-600">
								{#if !it.photo}<ImageOff size={16} />{/if}
							</div>
							<div class="min-w-0 flex-1">
								<div class="truncate text-neutral-100">{it.name}</div>
								<div class="truncate text-caption text-neutral-500">{it.path} · {it.when}</div>
							</div>
						</button>
					</li>
				{/each}
			</ul>
		</div>
		<aside class="sticky top-24 hidden h-fit rounded-2xl border border-neutral-800 bg-neutral-900 p-5 lg:block">
			<div class="mb-4 aspect-video rounded-xl bg-neutral-800"></div>
			<h2 class="text-h3 text-neutral-100">{sel.name}</h2>
			<p class="mt-1 flex items-center gap-1.5 text-body-sm text-neutral-400"><MapPin size={14} /> {sel.path}</p>
			<p class="mt-1 flex items-center gap-1.5 font-mono text-body-sm text-neutral-400"><Tag size={14} /> {sel.tag}</p>
			<p class="mt-4 text-caption text-neutral-500">Detail pane: the item page opens here, list stays in view.</p>
		</aside>
	</div>
</div>
