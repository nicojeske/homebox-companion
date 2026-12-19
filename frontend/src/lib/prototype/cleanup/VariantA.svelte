<script lang="ts">
	/**
	 * PROTOTYPE variant A, "Kinds first": Cleanup opens on the list of problem kinds with counts, in two
	 * groups (walk a room / at the desk). A kind opens its list: item kinds grouped by room (each room
	 * can be walked or selected whole), desk kinds as groups. Desktop: kinds | list | detail.
	 */
	import { ChevronRight, Footprints, GitMerge, ListChecks, GalleryHorizontal } from 'lucide-svelte';
	import { cp, KIND, WALK_KINDS, DESK_KINDS, type Kind, type Problem } from './state.svelte';
	import { KIND_ICON } from './icons';
	import ItemRow from './ItemRow.svelte';
	import Detail from './Detail.svelte';
	import SelectBar from './SelectBar.svelte';

	$effect(() => {
		if (cp.wide && !cp.kindOpen && !cp.walking) cp.kindOpen = 'notTagged';
	});
	const ITEM_KINDS: Kind[] = [...WALK_KINDS, 'vague'];
	const kinds = $derived(cp.walking ? WALK_KINDS : cp.kindOpen ? [cp.kindOpen] : []);
	const keyFor = (k: Kind | null) => (id: string) => (k ? [`${k}:${id}`] : WALK_KINDS.map((x) => `${x}:${id}`).filter((key) => cp.problem(key)));
	const dismissedCount = $derived(cp.dismissed.length);
</script>

{#snippet kindList()}
	<div class="flex flex-col gap-4">
		<div class="hidden text-h3 text-neutral-100 lg:block">Cleanup</div>
		<p class="text-body-sm text-neutral-400"><b class="text-neutral-100">{cp.total}</b> things to look at. Nothing here blocks anything.</p>
		{#if cp.variant === 'AC'}
			<button class="flex items-center justify-center gap-2 rounded-2xl bg-primary-600 py-3 font-medium text-white hover:bg-primary-500" onclick={() => cp.startOneByOne([], null)}><GalleryHorizontal size={18} /> Go through them one at a time</button>
		{/if}
		{#each [['Walk a room', 'Fixed at the item: take the phone and go room by room.', WALK_KINDS], ['At the desk', 'Comparing, merging and renaming.', DESK_KINDS]] as const as [title, sub, ks] (title)}
			<div>
				<div class="px-1 text-xxs font-semibold uppercase tracking-widest text-neutral-500">{title}</div>
				<div class="mb-1 px-1 text-caption text-neutral-600">{sub}</div>
				<div class="overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900">
					{#each ks as k (k)}
						{@const Icon = KIND_ICON[k]}
						{@const n = cp.count(k)}
						<button class="flex w-full items-center gap-3 border-b border-neutral-800 px-3 py-3 text-left last:border-0 {cp.kindOpen === k && !cp.walking ? 'bg-primary-500/15' : 'hover:bg-neutral-800'} {n ? '' : 'opacity-50'}" onclick={() => { cp.kindOpen = k; cp.walking = null; cp.focus = null; cp.clearSel(); }}>
							<Icon size={18} class="text-neutral-400" />
							<span class="flex-1 text-body-sm text-neutral-100">{KIND[k].label}</span>
							<span class="rounded-full px-2 text-caption {n ? 'bg-warning-500/20 text-warning-300' : 'text-success-400'}">{n || '✓'}</span>
							<ChevronRight size={16} class="text-neutral-600 lg:hidden" />
						</button>
					{/each}
				</div>
			</div>
		{/each}
		{#if cp.touch}
			<div>
				<div class="mb-1 px-1 text-xxs font-semibold uppercase tracking-widest text-neutral-500">Walk a room</div>
				<div class="flex flex-wrap gap-1.5">
					{#each cp.rooms as r (r.id)}
						<button class="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-caption {cp.walking === r.id ? 'border-warning-500 bg-warning-500/15 text-warning-200' : 'border-neutral-700 text-neutral-300'}" onclick={() => { cp.startWalk(r.id); cp.kindOpen = null; }}>
							<Footprints size={14} /> {r.name} <span class="text-neutral-500">{cp.roomCount(r.id)}</span>
						</button>
					{/each}
				</div>
			</div>
		{/if}
		{#if dismissedCount}
			<button class="px-1 text-left text-caption text-neutral-500" onclick={() => (cp.showDismissed = !cp.showDismissed)}>{cp.showDismissed ? 'Hide' : 'Show'} {dismissedCount} dismissed</button>
		{/if}
	</div>
{/snippet}

{#snippet groupHeader(title: string, probs: Problem[], room?: string)}
	{@const ids = probs.filter((p) => !cp.isDismissed(p)).map((p) => p.itemIds[0])}
	<div class="sticky top-14 z-10 -mx-1 flex items-center gap-2 bg-neutral-950/95 px-1 py-1.5 lg:top-0">
		<span class="flex-1 text-caption font-semibold text-neutral-300">{title} <span class="text-neutral-500">· {ids.length}</span></span>
		{#if cp.selecting || cp.wide}
			<button class="text-caption text-primary-400" onclick={() => { cp.selecting = true; cp.selected = [...new Set([...cp.selected, ...ids])]; }}>Select all</button>
		{/if}
		{#if room && cp.variant === 'AC'}
			<button class="flex items-center gap-1 rounded-full border border-neutral-700 px-2 py-0.5 text-caption text-neutral-300" title="One at a time" onclick={() => cp.startOneByOne(cp.kindOpen ? [cp.kindOpen] : [], room)}><GalleryHorizontal size={13} /> 1 by 1</button>
		{/if}
		{#if room && cp.touch && !cp.walking}
			<button class="flex items-center gap-1 rounded-full border border-neutral-700 px-2 py-0.5 text-caption text-neutral-300" onclick={() => cp.startWalk(room)}><Footprints size={13} /> Walk</button>
		{/if}
	</div>
{/snippet}

{#snippet list()}
	{@const k = cp.kindOpen}
	<div class="flex flex-col gap-1">
		{#if cp.walking}
			<div class="mb-2 hidden items-center gap-2 lg:flex"><span class="text-h4 text-neutral-100">Walking {cp.loc(cp.walking)?.name}</span></div>
			<p class="mb-2 text-caption text-neutral-400">Everything in {cp.loc(cp.walking)?.name} that's fixed at the item. Scan an item's tag to jump to it.</p>
			{#if cp.variant === 'AC'}
				<button class="mb-2 flex items-center justify-center gap-2 rounded-2xl bg-primary-600 py-2.5 font-medium text-white" onclick={() => cp.startOneByOne(WALK_KINDS, cp.walking)}><GalleryHorizontal size={18} /> {cp.loc(cp.walking)?.name} one at a time</button>
			{/if}
			{#each kinds as wk (wk)}
				{@const probs = cp.byKind(wk, cp.walking)}
				{#if probs.length}
					{@render groupHeader(KIND[wk].label, probs)}
					{#each probs as p (p.key)}<ItemRow {p} sub={cp.path(cp.item(p.itemIds[0])!.loc).split(' › ').slice(1).join(' › ') || 'Room itself'} />{/each}
				{/if}
			{/each}
			{#if !WALK_KINDS.some((wk) => cp.count(wk, cp.walking))}<p class="py-6 text-center text-body-sm text-success-400">{cp.loc(cp.walking)?.name} is clean ✓</p>{/if}
		{:else if k}
			<div class="mb-1 flex items-start gap-2">
				<div class="flex-1">
					<div class="hidden text-h4 text-neutral-100 lg:block">{KIND[k].label}</div>
					<p class="text-caption text-neutral-400">{KIND[k].blurb}</p>
				</div>
				{#if ITEM_KINDS.includes(k) && !cp.wide}
					<button class="flex items-center gap-1 rounded-full border border-neutral-700 px-3 py-1 text-caption text-neutral-300" onclick={() => (cp.selecting ? cp.clearSel() : (cp.selecting = true))}><ListChecks size={14} /> {cp.selecting ? 'Cancel' : 'Select'}</button>
				{/if}
				{#if k === 'tags' || k === 'locations'}
					<button class="flex items-center gap-1 rounded-full border border-neutral-700 px-3 py-1 text-caption text-neutral-300" onclick={() => cp.startMerge(k === 'tags' ? 'tags' : 'locs', [])}><GitMerge size={14} /> Merge any…</button>
				{/if}
			</div>
			{#if cp.variant === 'AC' && cp.count(k)}
				<button class="mb-1 flex items-center justify-center gap-2 rounded-xl border border-primary-500/50 py-2 text-body-sm text-primary-300 hover:bg-primary-500/10" onclick={() => cp.startOneByOne([k], null)}><GalleryHorizontal size={16} /> All {cp.count(k)} one at a time</button>
			{/if}
			{#if WALK_KINDS.includes(k)}
				{#each cp.rooms as r (r.id)}
					{@const probs = cp.byKind(k, r.id)}
					{#if probs.length}
						{@render groupHeader(r.name, probs, r.id)}
						{#each probs as p (p.key)}<ItemRow {p} sub={cp.path(cp.item(p.itemIds[0])!.loc).split(' › ').slice(1).join(' › ') || r.name} />{/each}
					{/if}
				{/each}
			{:else if k === 'vague'}
				{#each cp.byKind(k) as p (p.key)}<ItemRow {p} sub={`${p.why} · ${p.sub}`} />{/each}
			{:else}
				{#each cp.byKind(k) as p (p.key)}
					{@const active = cp.focus?.kind === 'problem' && cp.focus.key === p.key}
					<button class="flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left {active ? 'border-primary-500/60 bg-primary-500/15' : 'border-neutral-800 bg-neutral-900 hover:bg-neutral-800'} {cp.isDismissed(p) ? 'opacity-50' : ''}" onclick={() => (cp.focus = { kind: 'problem', key: p.key })}>
						<span class="min-w-0 flex-1">
							<span class="block truncate text-body-sm text-neutral-100 {k === 'sharedId' ? 'font-mono' : ''}">{p.title}</span>
							<span class="block truncate text-caption text-neutral-500">{p.sub}</span>
						</span>
						<ChevronRight size={16} class="text-neutral-600" />
					</button>
				{/each}
			{/if}
			{#if !cp.byKind(k).length}<p class="py-6 text-center text-body-sm text-success-400">Nothing left here ✓</p>{/if}
		{/if}
	</div>
	{#if (k && ITEM_KINDS.includes(k)) || cp.walking}<SelectBar kind={cp.walking ? null : k} keys={keyFor(cp.walking ? null : k)} />{/if}
{/snippet}

{#if cp.wide}
	<div class="grid grid-cols-[15rem_minmax(0,1fr)_minmax(0,1.15fr)] gap-5">
		<div>{@render kindList()}</div>
		<div class="min-h-[80dvh] border-x border-neutral-800 px-4">{@render list()}</div>
		<div class="sticky top-5 self-start"><Detail /></div>
	</div>
{:else if cp.focus}
	<Detail />
{:else if cp.kindOpen || cp.walking}
	{@render list()}
{:else}
	{@render kindList()}
{/if}
