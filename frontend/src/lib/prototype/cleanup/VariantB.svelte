<script lang="ts">
	/**
	 * PROTOTYPE variant B, "Rooms first": Cleanup opens on room cards with per-kind counts; desk work is a
	 * separate section. A room shows one card per item, grouped by the spot inside the room, with every
	 * problem of that item fixed in place. Walking the room (touch) is a toggle at its top.
	 * Desktop: rooms and desk kinds on the left, the room's cards (or a desk list + detail) on the right.
	 */
	import { ChevronRight, Footprints, Check, ListChecks, GitMerge } from 'lucide-svelte';
	import { tick } from 'svelte';
	import { cp, KIND, WALK_KINDS, DESK_KINDS, type Kind } from './state.svelte';
	import { KIND_ICON } from './icons';
	import Thumb from './Thumb.svelte';
	import ProblemFix from './ProblemFix.svelte';
	import Detail from './Detail.svelte';
	import SelectBar from './SelectBar.svelte';

	const CARD_KINDS: Kind[] = [...WALK_KINDS, 'vague'];
	let filter = $state<Kind | null>(null);
	$effect(() => {
		if (cp.wide && !cp.roomOpen && !cp.kindOpen) cp.roomOpen = cp.rooms[0].id;
	});
	// a scan (or a tap on a duplicate link) focuses an item: scroll its card into view
	$effect(() => {
		const f = cp.focus;
		if (f?.kind === 'item')
			tick().then(() => document.getElementById(`card-${f.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
	});
	const deskFocus = $derived(cp.focus?.kind === 'problem' && DESK_KINDS.includes(cp.problem(cp.focus.key)?.kind ?? 'vague') && cp.problem(cp.focus.key)?.kind !== 'vague');
	const sublocs = $derived.by(() => {
		if (!cp.roomOpen) return [];
		const items = cp.walkItems(cp.roomOpen).filter((i) => !filter || cp.itemProblems(i.id).some((p) => p.kind === filter && !cp.isDismissed(p)) || (cp.showDismissed && cp.itemProblems(i.id).some((p) => p.kind === filter)));
		const groups: { loc: string; items: typeof items }[] = [];
		for (const it of items) {
			const g = groups.find((x) => x.loc === it.loc);
			if (g) g.items.push(it);
			else groups.push({ loc: it.loc, items: [it] });
		}
		return groups;
	});
	const roomKindCount = (room: string, k: Kind) => cp.count(k, room);
	const keys = (id: string) => cp.itemProblems(id).filter((p) => CARD_KINDS.includes(p.kind) && (!filter || p.kind === filter)).map((p) => p.key);
</script>

{#snippet roomCards()}
	<div class="flex flex-col gap-2">
		{#each cp.rooms as r (r.id)}
			{@const n = cp.roomCount(r.id) + cp.count('vague', r.id)}
			<button class="flex items-center gap-3 rounded-2xl border px-3 py-3 text-left {cp.roomOpen === r.id && !cp.kindOpen ? 'border-primary-500/60 bg-primary-500/10' : 'border-neutral-800 bg-neutral-900 hover:bg-neutral-800'}" onclick={() => { cp.roomOpen = r.id; cp.kindOpen = null; cp.focus = null; cp.clearSel(); }}>
				<span class="min-w-0 flex-1">
					<span class="flex items-center gap-2 text-body font-medium text-neutral-100">{r.name}{#if cp.walking === r.id}<Footprints size={14} class="text-warning-400" />{/if}</span>
					<span class="mt-1 flex flex-wrap gap-2.5 text-caption text-neutral-400">
						{#each CARD_KINDS as k (k)}
							{@const c = roomKindCount(r.id, k)}
							{#if c}
								{@const Icon = KIND_ICON[k]}
								<span class="flex items-center gap-1" title={KIND[k].label}><Icon size={13} /> {c}</span>
							{/if}
						{/each}
						{#if !n}<span class="text-success-400">clean ✓</span>{/if}
					</span>
				</span>
				<span class="text-h4 {n ? 'text-warning-300' : 'text-success-400'}">{n || ''}</span>
				<ChevronRight size={16} class="text-neutral-600 lg:hidden" />
			</button>
		{/each}
	</div>
{/snippet}

{#snippet deskRows()}
	<div class="overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900">
		{#each DESK_KINDS.filter((k) => k !== 'vague') as k (k)}
			{@const Icon = KIND_ICON[k]}
			{@const n = cp.count(k)}
			<button class="flex w-full items-center gap-3 border-b border-neutral-800 px-3 py-2.5 text-left last:border-0 {cp.kindOpen === k ? 'bg-primary-500/15' : 'hover:bg-neutral-800'} {n ? '' : 'opacity-50'}" onclick={() => { cp.kindOpen = k; cp.roomOpen = null; cp.focus = null; }}>
				<Icon size={16} class="text-neutral-400" />
				<span class="flex-1 text-body-sm text-neutral-200">{KIND[k].label}</span>
				<span class="text-caption {n ? 'text-warning-300' : 'text-success-400'}">{n || '✓'}</span>
			</button>
		{/each}
	</div>
{/snippet}

{#snippet home()}
	<div class="flex flex-col gap-4">
		<div class="hidden text-h3 text-neutral-100 lg:block">Cleanup</div>
		<div>
			<div class="mb-1.5 px-1 text-xxs font-semibold uppercase tracking-widest text-neutral-500">Rooms</div>
			{@render roomCards()}
		</div>
		<div>
			<div class="mb-1.5 px-1 text-xxs font-semibold uppercase tracking-widest text-neutral-500">At the desk</div>
			{@render deskRows()}
		</div>
	</div>
{/snippet}

{#snippet room()}
	{@const r = cp.loc(cp.roomOpen!)!}
	{@const itemsN = cp.walkItems(r.id).length}
	<div class="flex flex-col gap-3">
		<div class="flex items-center gap-2">
			<div class="flex-1">
				<div class="hidden text-h3 text-neutral-100 lg:block">{r.name}</div>
				<div class="text-caption text-neutral-400">{itemsN} item{itemsN === 1 ? '' : 's'} need a look</div>
			</div>
			<button class="flex items-center gap-1 rounded-full border border-neutral-700 px-3 py-1 text-caption text-neutral-300" onclick={() => (cp.selecting ? cp.clearSel() : (cp.selecting = true))}><ListChecks size={14} /> {cp.selecting ? 'Cancel' : 'Select'}</button>
		</div>
		{#if cp.touch}
			{#if cp.walking === r.id}
				<div class="rounded-2xl border border-warning-500/40 bg-warning-500/10 p-3 text-body-sm text-warning-200">Walking {r.name}. Scan an item's tag and its card comes up. Scan a spare tag to tag the highlighted item, or a location code to move it out of a catch-all.</div>
			{:else}
				<button class="flex items-center justify-center gap-2 rounded-2xl bg-warning-500 py-3 font-medium text-black" onclick={() => cp.startWalk(r.id)}><Footprints size={18} /> Walk {r.name} with the scanner</button>
			{/if}
		{/if}
		<div class="flex flex-wrap gap-1.5">
			{#each [null, ...CARD_KINDS] as k (k ?? 'all')}
				{@const c = k ? cp.count(k, r.id) : null}
				{#if !k || c}
					<button class="rounded-full px-3 py-1 text-caption {filter === k ? 'bg-primary-600 text-white' : 'border border-neutral-700 text-neutral-300'}" onclick={() => (filter = k)}>{k ? `${KIND[k].label} ${c}` : 'All'}</button>
				{/if}
			{/each}
		</div>
		{#each sublocs as g (g.loc)}
			<div class="mt-1 flex items-center gap-2 px-1">
				<span class="flex-1 text-caption font-semibold text-neutral-300">{cp.path(g.loc).split(' › ').slice(1).join(' › ') || r.name}{cp.inCatchAll(g.loc) ? ' · catch-all' : ''}</span>
				{#if cp.selecting}<button class="text-caption text-primary-400" onclick={() => (cp.selected = [...new Set([...cp.selected, ...g.items.map((i) => i.id)])])}>Select all</button>{/if}
			</div>
			<div class="grid gap-2 lg:grid-cols-2">
				{#each g.items as it (it.id)}
					{@const probs = cp.itemProblems(it.id).filter((p) => CARD_KINDS.includes(p.kind) && (!filter || p.kind === filter))}
					{@const hot = cp.focus?.kind === 'item' && cp.focus.id === it.id}
					{@const sel = cp.selected.includes(it.id)}
					<div id="card-{it.id}" class="rounded-2xl border p-3 transition {hot ? 'border-warning-500 bg-warning-500/10 ring-2 ring-warning-500/40' : sel ? 'border-primary-500 bg-primary-500/10' : 'border-neutral-800 bg-neutral-900'}">
						<button class="flex w-full items-center gap-3 text-left" onclick={() => (cp.selecting ? cp.toggleSel(it.id) : (cp.focus = hot ? null : { kind: 'item', id: it.id }))}>
							{#if cp.selecting}
								<span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border {sel ? 'border-primary-500 bg-primary-600 text-white' : 'border-neutral-600'}">{#if sel}<Check size={14} />{/if}</span>
							{/if}
							<Thumb id={it.id} size={52} />
							<span class="min-w-0 flex-1">
								<span class="block truncate text-body-sm font-medium text-neutral-100">{it.name}</span>
								<span class="block text-caption text-neutral-500">{probs.filter((p) => !cp.isDismissed(p)).length} to fix{it.state === 'lent' ? ` · lent to ${it.lentTo}` : ''}</span>
							</span>
						</button>
						{#if !cp.selecting}
							<div class="mt-2 flex flex-col gap-2 border-t border-neutral-800 pt-2">
								{#each probs as p (p.key)}<ProblemFix {p} />{/each}
								{#if !probs.length}<span class="text-caption text-success-400">All fixed ✓</span>{/if}
							</div>
						{/if}
					</div>
				{/each}
			</div>
		{/each}
		{#if !sublocs.length}<p class="py-8 text-center text-body-sm text-success-400">{r.name} is clean ✓</p>{/if}
	</div>
	<SelectBar kind={filter} {keys} />
{/snippet}

{#snippet desk()}
	{@const k = cp.kindOpen!}
	<div class="flex flex-col gap-2">
		<div class="flex items-start gap-2">
			<div class="flex-1">
				<div class="hidden text-h4 text-neutral-100 lg:block">{KIND[k].label}</div>
				<p class="text-caption text-neutral-400">{KIND[k].blurb}</p>
			</div>
			{#if k === 'tags' || k === 'locations'}
				<button class="flex items-center gap-1 rounded-full border border-neutral-700 px-3 py-1 text-caption text-neutral-300" onclick={() => cp.startMerge(k === 'tags' ? 'tags' : 'locs', [])}><GitMerge size={14} /> Merge any…</button>
			{/if}
		</div>
		{#if !cp.wide}
			<div class="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
				{#each DESK_KINDS.filter((x) => x !== 'vague') as dk (dk)}
					<button class="shrink-0 rounded-full px-3 py-1 text-caption {dk === k ? 'bg-primary-600 text-white' : 'border border-neutral-700 text-neutral-300'}" onclick={() => (cp.kindOpen = dk)}>{KIND[dk].label} {cp.count(dk)}</button>
				{/each}
			</div>
		{/if}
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
		{#if !cp.byKind(k).length}<p class="py-6 text-center text-body-sm text-success-400">Nothing left here ✓</p>{/if}
	</div>
{/snippet}

{#if cp.wide}
	<div class="grid grid-cols-[16rem_minmax(0,1fr)] gap-6">
		<div class="flex flex-col gap-4">
			<div class="text-h3 text-neutral-100">Cleanup</div>
			<div><div class="mb-1.5 px-1 text-xxs font-semibold uppercase tracking-widest text-neutral-500">Rooms</div>{@render roomCards()}</div>
			<div><div class="mb-1.5 px-1 text-xxs font-semibold uppercase tracking-widest text-neutral-500">At the desk</div>{@render deskRows()}</div>
		</div>
		{#if cp.kindOpen}
			<div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-5">
				<div>{@render desk()}</div>
				<div class="sticky top-5 self-start"><Detail /></div>
			</div>
		{:else if cp.roomOpen && deskFocus}
			<div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-5">
				<div>{@render room()}</div>
				<div class="sticky top-5 self-start"><Detail /></div>
			</div>
		{:else if cp.roomOpen}
			<div>{@render room()}</div>
		{/if}
	</div>
{:else if cp.pushed}
	<Detail />
{:else if cp.kindOpen}
	{@render desk()}
{:else if cp.roomOpen}
	{@render room()}
{:else}
	{@render home()}
{/if}
