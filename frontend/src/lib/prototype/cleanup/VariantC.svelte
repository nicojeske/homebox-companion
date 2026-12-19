<script lang="ts">
	/**
	 * PROTOTYPE variant C, "One at a time": Cleanup is a queue. One problem fills the screen with big fix
	 * buttons, Skip and Dismiss; fixing or dismissing brings up the next. Room and kind chips narrow the
	 * queue (walk kinds come room by room, desk kinds after). Duplicates, shared IDs, tags and locations
	 * show their full compare / merge card in the queue. Desktop: the queue on the left, the card right.
	 */
	import { SkipForward, ChevronLeft, Footprints, RotateCcw, MapPin, List } from 'lucide-svelte';
	import { cp, KIND, WALK_KINDS, DESK_KINDS, fmtAid, isTagged, type Kind } from './state.svelte';
	import { KIND_ICON } from './icons';
	import Thumb from './Thumb.svelte';
	import ProblemFix from './ProblemFix.svelte';
	import Detail from './Detail.svelte';

	// embedded (variant AC): started from one of A's lists, scoped to it, with a way back
	let { embedded = false }: { embedded?: boolean } = $props();
	const q = $derived(cp.queue);
	const pos = $derived(Math.min(cp.queuePos, Math.max(q.length - 1, 0)));
	const cur = $derived(q[pos]);
	// the queue drives the focus: the detail for desk kinds and the scan target in a walk both read it
	$effect(() => {
		const key = cur?.key;
		if (key && !(cp.focus?.kind === 'problem' && cp.focus.key === key)) cp.focus = { kind: 'problem', key };
	});
	const it = $derived(cur && cur.itemIds.length === 1 && [...WALK_KINDS, 'vague'].includes(cur.kind) ? cp.item(cur.itemIds[0]) : undefined);
	function skip() {
		if (cur) cp.skipped = [...new Set([...cp.skipped, cur.key])];
		cp.queuePos = pos + 1 >= q.length ? 0 : pos + 1;
	}
	function toggleKind(k: Kind) {
		cp.queueKinds = cp.queueKinds.includes(k) ? cp.queueKinds.filter((x) => x !== k) : [...cp.queueKinds, k];
		cp.queuePos = 0;
	}
	const roomName = $derived(cp.roomOpen ? cp.loc(cp.roomOpen)?.name : 'All rooms');
</script>

{#snippet backBar()}
	{#if embedded}
		<button class="flex items-center gap-2 self-start rounded-full border border-neutral-700 px-3 py-1 text-caption text-neutral-300 hover:bg-neutral-800" onclick={() => cp.stopOneByOne()}><List size={14} /> Back to the list</button>
	{/if}
{/snippet}

{#snippet filters()}
	<div class="flex flex-col gap-2">
		<div class="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 lg:flex-wrap">
			<button class="shrink-0 rounded-full px-3 py-1 text-caption {!cp.roomOpen ? 'bg-neutral-200 text-black' : 'border border-neutral-700 text-neutral-300'}" onclick={() => { cp.roomOpen = null; cp.walking = null; cp.queuePos = 0; }}>All rooms</button>
			{#each cp.rooms as r (r.id)}
				<button class="shrink-0 rounded-full px-3 py-1 text-caption {cp.roomOpen === r.id ? 'bg-neutral-200 text-black' : 'border border-neutral-700 text-neutral-300'}" onclick={() => { cp.roomOpen = r.id; cp.queuePos = 0; if (cp.walking) cp.walking = r.id; }}>{r.name} <span class="opacity-60">{cp.roomCount(r.id)}</span></button>
			{/each}
		</div>
		<div class="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 lg:flex-wrap">
			{#each [...WALK_KINDS, ...DESK_KINDS] as k (k)}
				{@const Icon = KIND_ICON[k]}
				{@const n = cp.count(k, cp.roomOpen)}
				<button class="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-caption {cp.queueKinds.includes(k) ? 'bg-primary-600 text-white' : 'border border-neutral-700 text-neutral-400'} {n ? '' : 'opacity-40'}" onclick={() => toggleKind(k)}><Icon size={13} /> {KIND[k].label} {n}</button>
			{/each}
		</div>
	</div>
{/snippet}

{#snippet card()}
	{#if !cur}
		<div class="flex flex-col items-center gap-3 rounded-3xl border border-success-500/30 bg-success-500/10 p-8 text-center">
			<div class="text-h3 text-success-400">All done ✓</div>
			<p class="text-body-sm text-neutral-400">Nothing left in {roomName}{cp.queueKinds.length ? ' for these kinds' : ''}.</p>
			{#if cp.queueKinds.length || cp.roomOpen}<button class="rounded-full border border-neutral-700 px-4 py-1.5 text-body-sm text-neutral-200" onclick={() => { cp.queueKinds = []; cp.roomOpen = null; cp.walking = null; }}>Show everything</button>{/if}
		</div>
	{:else}
		{@const Icon = KIND_ICON[cur.kind]}
		<div class="mb-2 flex items-center gap-2 text-caption text-neutral-400">
			<span class="flex-1">{pos + 1} of {q.length}{cp.skipped.length ? ` · ${cp.skipped.length} skipped` : ''}</span>
			<span class="flex items-center gap-1 rounded-full bg-warning-500/15 px-2 py-0.5 text-warning-300"><Icon size={13} /> {KIND[cur.kind].one}</span>
		</div>
		<div class="mb-3 h-1 overflow-hidden rounded-full bg-neutral-800"><div class="h-full bg-primary-500 transition-all" style="width:{((pos + 1) / q.length) * 100}%"></div></div>
		{#if it}
			{@const others = cp.itemProblems(it.id).filter((x) => x.key !== cur.key && !cp.isDismissed(x))}
			<div class="rounded-3xl border border-neutral-800 bg-neutral-900 p-4">
				<div class="flex flex-col items-center gap-3 text-center">
					<Thumb id={it.id} size={cp.wide ? 160 : 128} />
					<div>
						<div class="text-h3 text-neutral-100">{it.name}</div>
						<div class="mt-1 flex items-center justify-center gap-1 text-body-sm text-neutral-400"><MapPin size={14} /> {cp.path(it.loc)}</div>
						<div class="mt-1 font-mono text-caption {isTagged(it.aid) ? 'text-neutral-300' : 'text-neutral-600'}">{isTagged(it.aid) ? fmtAid(it.aid) : 'not tagged'}</div>
					</div>
				</div>
				<div class="my-4 border-t border-neutral-800 pt-4">
					<div class="text-body font-semibold text-neutral-100">{KIND[cur.kind].one}{cur.why ? ` · ${cur.why}` : ''}</div>
					<div class="mb-3 text-body-sm text-neutral-400">{KIND[cur.kind].blurb}</div>
					<ProblemFix p={cur} size="lg" showLabel={false} />
				</div>
				{#if others.length}
					<div class="text-caption text-neutral-500">Also on this item: {others.map((x) => KIND[x.kind].one.toLowerCase()).join(', ')}</div>
				{/if}
			</div>
		{:else}
			<div class="rounded-3xl border border-neutral-800 bg-neutral-900 p-4"><Detail /></div>
		{/if}
		<div class="mt-3 flex items-center gap-2">
			<button class="flex min-h-touch items-center gap-1 rounded-xl px-3 text-body-sm text-neutral-400 disabled:opacity-30" disabled={pos === 0} onclick={() => (cp.queuePos = pos - 1)}><ChevronLeft size={18} /> Back</button>
			<span class="flex-1"></span>
			<button class="flex min-h-touch items-center gap-2 rounded-xl border border-neutral-700 px-5 text-body text-neutral-200" onclick={skip}>Skip <SkipForward size={18} /></button>
		</div>
	{/if}
{/snippet}

{#if cp.wide}
	<div class="grid grid-cols-[minmax(0,22rem)_minmax(0,1fr)] gap-6">
		<div class="flex flex-col gap-3">
			<div class="text-h3 text-neutral-100">{embedded ? 'One at a time' : 'Cleanup'}</div>
			{@render backBar()}
			{@render filters()}
			<div class="flex max-h-[70dvh] flex-col overflow-y-auto rounded-2xl border border-neutral-800">
				{#each q as p, i (p.key)}
					{@const Icon = KIND_ICON[p.kind]}
					<button class="flex items-center gap-2 border-b border-neutral-900 px-3 py-2 text-left {i === pos ? 'bg-primary-500/15' : 'hover:bg-neutral-900'} {cp.skipped.includes(p.key) ? 'opacity-50' : ''}" onclick={() => (cp.queuePos = i)}>
						<Icon size={14} class="shrink-0 text-neutral-500" />
						<span class="min-w-0 flex-1 truncate text-body-sm text-neutral-200">{p.title}</span>
						<span class="shrink-0 text-xxs text-neutral-600">{p.room ? cp.loc(p.room)?.name : 'desk'}</span>
					</button>
				{/each}
			</div>
		</div>
		<div class="max-w-2xl">{@render card()}</div>
	</div>
{:else}
	<div class="flex flex-col gap-3">
		{@render backBar()}
		<div class="flex items-center gap-2">
			<span class="flex-1 text-body-sm text-neutral-400"><b class="text-neutral-100">{cp.total}</b> to look at</span>
			{#if cp.touch && cp.roomOpen && cp.walking !== cp.roomOpen}
				<button class="flex items-center gap-1 rounded-full bg-warning-500 px-3 py-1 text-caption font-medium text-black" onclick={() => cp.startWalk(cp.roomOpen!)}><Footprints size={14} /> Walk {roomName}</button>
			{/if}
			{#if cp.skipped.length}<button class="flex items-center gap-1 text-caption text-neutral-500" onclick={() => { cp.skipped = []; cp.queuePos = 0; }}><RotateCcw size={13} /> restart</button>{/if}
		</div>
		{@render filters()}
		{@render card()}
	</div>
{/if}
