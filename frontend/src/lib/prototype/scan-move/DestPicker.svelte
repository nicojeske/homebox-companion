<script lang="ts">
	// PROTOTYPE: pick a move-task destination by hand: a location, "Lend to …" or "Gone (reason)".
	import { MapPin, Handshake, Archive, X } from 'lucide-svelte';
	import { ps, LOCS, REASONS } from './state.svelte';
	let tab = $state<'loc' | 'lend' | 'gone'>('loc');
	let who = $state('');
	let due = $state('');
</script>

{#if ps.destPicker}
	<div class="fixed inset-0 z-[70] bg-black/50" onclick={() => (ps.destPicker = false)} role="presentation"></div>
	<div class="fixed bottom-0 left-1/2 z-[71] w-full max-w-md -translate-x-1/2 rounded-t-3xl bg-neutral-900 p-4 pb-8">
		<div class="mb-3 flex items-center">
			<span class="flex-1 text-h4 text-neutral-100">Where do scanned items go?</span>
			<button onclick={() => (ps.destPicker = false)} class="text-neutral-400" aria-label="Close"><X size={20} /></button>
		</div>
		<div class="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-neutral-800 p-1 text-body-sm">
			<button class="flex items-center justify-center gap-1 rounded-lg py-1.5 {tab === 'loc' ? 'bg-neutral-600 text-white' : 'text-neutral-400'}" onclick={() => (tab = 'loc')}><MapPin size={14} /> Location</button>
			<button class="flex items-center justify-center gap-1 rounded-lg py-1.5 {tab === 'lend' ? 'bg-neutral-600 text-white' : 'text-neutral-400'}" onclick={() => (tab = 'lend')}><Handshake size={14} /> Lend to</button>
			<button class="flex items-center justify-center gap-1 rounded-lg py-1.5 {tab === 'gone' ? 'bg-neutral-600 text-white' : 'text-neutral-400'}" onclick={() => (tab = 'gone')}><Archive size={14} /> Gone</button>
		</div>
		{#if tab === 'loc'}
			<p class="mb-2 text-caption text-neutral-500">Scan a location code, or pick one</p>
			{#each LOCS as l (l.id)}
				<button class="block w-full rounded-lg px-2 py-2.5 text-left text-body-sm text-neutral-200 hover:bg-neutral-800" onclick={() => ps.setDest({ kind: 'loc', loc: l })}>{l.path}</button>
			{/each}
		{:else if tab === 'lend'}
			<input class="w-full rounded-xl border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-neutral-100" placeholder="Borrower" bind:value={who} />
			<div class="my-2 flex flex-wrap gap-1.5">
				{#each ps.borrowers as b (b)}<button class="rounded-full border border-neutral-700 px-2.5 py-1 text-caption text-neutral-300" onclick={() => (who = b)}>{b}</button>{/each}
			</div>
			<label class="block text-caption text-neutral-500">Due back (optional)<input type="date" class="mt-1 w-full rounded-xl border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-100" bind:value={due} /></label>
			<button class="mt-3 min-h-touch w-full rounded-xl bg-primary-600 text-white disabled:opacity-40" disabled={!who} onclick={() => ps.setDest({ kind: 'lend', to: who, due: due || null })}>Lend scanned items to {who || '…'}</button>
		{:else}
			<p class="mb-2 text-caption text-neutral-500">Reason (date: today). Buyer, price and notes go on the item page later.</p>
			<div class="grid grid-cols-2 gap-2">
				{#each REASONS as r (r)}<button class="min-h-touch rounded-xl border border-neutral-700 text-body-sm text-neutral-200" onclick={() => ps.setDest({ kind: 'gone', reason: r })}>{r}</button>{/each}
			</div>
		{/if}
	</div>
{/if}
