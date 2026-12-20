<script lang="ts">
	// PROTOTYPE: one Review card (A and B). Number large beside the photo, blockers resolved in place.
	import { X, TriangleAlert, ScanLine, ChevronRight, MapPin } from 'lucide-svelte';
	import { ps, fmtAid, type Draft } from './state.svelte';
	import Thumb from './Thumb.svelte';

	let { d, target = false, pickable = false }: { d: Draft; target?: boolean; pickable?: boolean } = $props();
	const block = $derived(ps.blocker(d));
	const dupItem = $derived(d.dup ? ps.item(d.dup.itemId) : undefined);
</script>

<div class="rounded-xl border bg-neutral-900 {target ? 'border-warning-500 ring-1 ring-warning-500/50' : block ? 'border-error-500/50' : 'border-neutral-800'}">
	{#if target}
		<div class="flex items-center gap-1.5 rounded-t-xl bg-warning-500/15 px-3 py-1 text-xxs font-medium text-warning-300"><ScanLine size={12} /> Next scan goes here</div>
	{/if}
	<div class="flex items-center gap-3 p-3">
		<button class="flex min-w-0 flex-1 items-center gap-3 text-left" onclick={() => (ps.formOpen = d.id)}>
			<Thumb hue={d.hue} size={52} />
			<span class="min-w-0 flex-1">
				<span class="block truncate font-medium {d.name ? 'text-neutral-100' : 'italic text-warning-400'}">{d.name || 'No name yet'}</span>
				<span class="block truncate text-caption text-neutral-500">
					{#if d.loc}<MapPin size={11} class="inline text-primary-400" /> {ps.path(d.loc)}{:else}{d.tags.join(', ') || d.description}{/if}
				</span>
			</span>
			<span class="text-right font-mono leading-tight {d.aid ? 'text-neutral-100' : 'text-neutral-600'}">
				{#if d.aid}<span class="block text-caption">{fmtAid(d.aid).slice(0, 3)}</span><span class="block text-h4 underline">{fmtAid(d.aid).slice(4)}</span>{:else}<span class="text-caption">no tag</span>{/if}
			</span>
			<ChevronRight size={16} class="text-neutral-600" />
		</button>
		<button class="flex min-h-touch min-w-touch items-center justify-center text-neutral-500 hover:text-neutral-200" aria-label="Leave out" onclick={() => ps.setInclude(d.id, false)}><X size={18} /></button>
	</div>
	{#if pickable && !target && !d.aid && ps.touch}
		<button class="w-full border-t border-neutral-800 py-1.5 text-caption text-neutral-500" onclick={() => (ps.current = d.id)}>Send scans here</button>
	{/if}
	{#if block === 'Likely duplicate' && dupItem}
		<div class="border-t border-error-500/30 px-3 py-2 text-body-sm">
			<div class="mb-2 flex items-center gap-1.5 text-error-300"><TriangleAlert size={14} /> Likely duplicate of {dupItem.name} · {d.dup?.why}</div>
			<div class="flex gap-2">
				<button class="flex-1 rounded-lg bg-neutral-800 py-1.5 text-caption text-neutral-100" onclick={() => ps.resolveDup(d.id, 'have it')}>This is it · leave out</button>
				<button class="flex-1 rounded-lg bg-neutral-800 py-1.5 text-caption text-neutral-100" onclick={() => ps.resolveDup(d.id, 'another')}>It's another one</button>
			</div>
		</div>
	{:else if block === 'No name'}
		<div class="border-t border-error-500/30 px-3 py-2">
			<input class="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-body-sm text-neutral-100" placeholder="Name it ({d.description})" bind:value={d.name} />
		</div>
	{/if}
</div>
