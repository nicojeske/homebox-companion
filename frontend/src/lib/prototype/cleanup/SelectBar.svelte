<script lang="ts">
	/**
	 * PROTOTYPE: the bulk count bar for Cleanup item lists (decided in "How do bulk actions work?"):
	 * every action always shown, Dismiss … for these added in Cleanup. Sits above the tab bar on phones.
	 */
	import { Printer, MapPin, EyeOff, Ellipsis, X } from 'lucide-svelte';
	import { cp, KIND, type Kind } from './state.svelte';

	let { kind, keys }: { kind: Kind | null; keys: (id: string) => string[] } = $props();
	const n = $derived(cp.selected.length);
	let more = $state(false);
</script>

{#if cp.selecting || n}
	<div class="fixed inset-x-2 bottom-20 z-[55] rounded-2xl border border-primary-500/50 bg-neutral-900 p-2 shadow-2xl lg:sticky lg:inset-x-auto lg:bottom-3 lg:mt-3">
		<div class="flex flex-wrap items-center gap-1.5">
			<span class="px-2 text-body-sm font-semibold text-neutral-100">{n} selected</span>
			<span class="flex-1"></span>
			<button disabled={!n} class="flex items-center gap-1.5 rounded-full bg-primary-600 px-3 py-1.5 text-caption font-medium text-white disabled:opacity-40" onclick={() => cp.print(cp.selected)}><Printer size={14} /> Print tags</button>
			<button disabled={!n} class="flex items-center gap-1.5 rounded-full border border-neutral-700 px-3 py-1.5 text-caption text-neutral-200 disabled:opacity-40" onclick={() => (cp.sheet = { kind: 'move', ids: cp.selected })}><MapPin size={14} /> Move</button>
			<button disabled={!n} class="flex items-center gap-1.5 rounded-full border border-neutral-700 px-3 py-1.5 text-caption text-neutral-200 disabled:opacity-40" onclick={() => cp.dismiss(cp.selected.flatMap(keys), `${n} dismissed${kind ? `: ${KIND[kind].dismiss.toLowerCase()}` : ''}`)}><EyeOff size={14} /> Dismiss{kind ? ` · ${KIND[kind].dismiss}` : ''}</button>
			<div class="relative">
				<button class="flex items-center rounded-full border border-neutral-700 p-1.5 text-neutral-300" aria-label="More actions" onclick={() => (more = !more)}><Ellipsis size={16} /></button>
				{#if more}
					<div class="absolute bottom-10 right-0 w-44 rounded-xl border border-neutral-700 bg-neutral-900 p-1 text-body-sm shadow-xl">
						{#each ['Lend…', 'Gone…', 'Add tag', 'Remove tag', 'Delete'] as a (a)}
							<button class="block w-full rounded-lg px-3 py-1.5 text-left text-neutral-200 hover:bg-neutral-800" onclick={() => { more = false; cp.toast(`${a}: as decided in "How do bulk actions work?" (not built here)`, 'info'); }}>{a}</button>
						{/each}
					</div>
				{/if}
			</div>
			<button class="p-1.5 text-neutral-500" aria-label="Clear selection" onclick={() => cp.clearSel()}><X size={16} /></button>
		</div>
	</div>
{/if}
