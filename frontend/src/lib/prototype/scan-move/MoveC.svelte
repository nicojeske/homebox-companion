<script lang="ts">
	// PROTOTYPE move task C: sort into bins. Each destination is a bin; scanning a location adds or
	// activates one. Items scanned before any bin wait in "Unsorted". Camera is a floating PiP.
	import { MapPin, Handshake, Archive, Plus, Inbox } from 'lucide-svelte';
	import { ps, destLabel, type Dest } from './state.svelte';
	import Viewfinder from './Viewfinder.svelte';
	import LogRow from './LogRow.svelte';
	const waiting = $derived(ps.log.filter((r) => r.note === 'waiting for a destination' && r.status === 'queued'));
	const inBin = $derived(ps.log.filter((r) => r.bin === ps.activeBin && r.status !== 'queued'));
	const skipped = $derived(ps.log.filter((r) => r.status === 'skipped'));
	const count = (i: number) => ps.log.filter((r) => r.bin === i && r.status === 'done').length;
</script>

{#snippet icon(d: Dest)}
	{#if d.kind === 'loc'}<MapPin size={16} />{:else if d.kind === 'lend'}<Handshake size={16} />{:else}<Archive size={16} />{/if}
{/snippet}

<div class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2">
	{#each ps.bins as b, i (destLabel(b))}
		<button class="w-36 shrink-0 rounded-2xl border-2 p-3 text-left {i === ps.activeBin ? 'border-primary-400 bg-primary-500/15' : 'border-neutral-800 bg-neutral-900'}" onclick={() => (ps.activeBin = i)}>
			<div class="flex items-center gap-1 {b.kind === 'lend' ? 'text-warning-300' : 'text-neutral-300'}">{@render icon(b)}<span class="text-h3">{count(i)}</span></div>
			<div class="mt-1 line-clamp-2 text-caption text-neutral-200">{destLabel(b)}</div>
			{#if i === ps.activeBin}<div class="mt-1 text-xxs uppercase tracking-widest text-primary-300">scans go here</div>{/if}
		</button>
	{/each}
	<button class="flex w-28 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-neutral-700 p-3 text-caption text-neutral-400" onclick={() => (ps.destPicker = true)}><Plus size={18} /> Location, Lend to, Gone</button>
</div>
<p class="mb-3 text-caption text-neutral-500">Scan a location code to add or switch bins. Tap a bin to switch by hand.</p>

{#if waiting.length || !ps.bins.length}
	<div class="mb-3 rounded-2xl border border-warning-500/30 bg-warning-500/5 p-3">
		<div class="mb-1 flex items-center gap-1.5 text-body-sm text-warning-300"><Inbox size={16} /> Unsorted · {waiting.length}</div>
		<p class="text-caption text-neutral-500">Items scanned before any bin wait here and go into the first bin you open.</p>
		{#each waiting as r (r.id)}<LogRow {r} compact />{/each}
	</div>
{/if}

{#if ps.bins.length}
	<div class="mb-1 text-caption text-neutral-500">In "{destLabel(ps.bins[ps.activeBin])}"</div>
	<div class="space-y-1.5">
		{#each ps.log.filter((r) => r.status === 'queued' && r.note !== 'waiting for a destination') as r (r.id)}<LogRow {r} showDest={false} />{/each}
		{#each inBin as r (r.id)}<LogRow {r} showDest={false} />{:else}<p class="py-3 text-center text-caption text-neutral-600">Nothing here yet.</p>{/each}
	</div>
{/if}
{#if skipped.length}
	<div class="mt-4 mb-1 text-caption text-neutral-500">Not for this task</div>
	<div class="divide-y divide-neutral-800">{#each skipped as r (r.id)}<LogRow {r} compact />{/each}</div>
{/if}

{#if ps.taskCamera}
	<div class="fixed right-3 bottom-20 z-40 w-36 shadow-2xl"><Viewfinder h="h-28" /></div>
{/if}
