<script lang="ts">
	// PROTOTYPE: location picker sheet (search + tree list, "or scan a location code" on touch).
	import { X, Search, ScanLine } from 'lucide-svelte';
	import { ps } from './state.svelte';

	let { open, title, onpick, onclose, exclude = [], allowTop = false }: { open: boolean; title: string; onpick: (id: string | null) => void; onclose: () => void; exclude?: string[]; allowTop?: boolean } = $props();
	let q = $state('');
	const list = $derived(ps.locs.filter((l) => !exclude.includes(l.id) && ps.path(l.id).toLowerCase().includes(q.toLowerCase())));
</script>

{#if open}
	<div class="fixed inset-0 z-[65] flex items-end justify-center bg-black/60 lg:items-center" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
		<div class="max-h-[80dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-neutral-800 bg-neutral-900 p-4 lg:rounded-2xl">
			<div class="mb-3 flex items-center gap-2">
				<h2 class="flex-1 text-h4 text-neutral-100">{title}</h2>
				<button class="text-neutral-400" aria-label="Close" onclick={onclose}><X size={20} /></button>
			</div>
			{#if ps.touch}<div class="mb-2 flex items-center gap-2 text-caption text-warning-300"><ScanLine size={14} /> or scan a location code</div>{/if}
			<label class="mb-2 flex items-center gap-2 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-400"><Search size={16} /><input class="flex-1 bg-transparent text-neutral-100 outline-none" placeholder="Search locations" bind:value={q} /></label>
			{#if allowTop}<button class="block w-full rounded-lg px-3 py-2 text-left text-body-sm text-neutral-300 hover:bg-neutral-800" onclick={() => onpick(null)}>Top level (no parent)</button>{/if}
			{#each list as l (l.id)}
				<button class="block w-full truncate rounded-lg px-3 py-2 text-left text-body-sm text-neutral-200 hover:bg-neutral-800" style="padding-left:{0.75 + (ps.chain(l.id).length - 1) * 1}rem" onclick={() => onpick(l.id)}>
					{l.name}{#if l.catchAll}<span class="ml-1 text-caption text-warning-400">catch-all</span>{/if}
				</button>
			{/each}
		</div>
	</div>
{/if}
