<script lang="ts">
	// PROTOTYPE: one move-log row. Queued rows spin, done rows say what changed and offer Undo.
	import { Loader, Undo2, CircleSlash, Hourglass } from 'lucide-svelte';
	import { ps, destLabel, type LogRow } from './state.svelte';
	let { r, compact = false, showDest = true }: { r: LogRow; compact?: boolean; showDest?: boolean } = $props();
	const special = $derived(!!r.note && /returned|back|switched|ended/.test(r.note));
</script>

<div class="flex items-center gap-2.5 {compact ? 'py-1.5' : 'rounded-xl border border-neutral-800 bg-neutral-900 p-2.5'} {r.status === 'undone' ? 'opacity-40' : ''}">
	{#if r.status === 'queued' && r.note === 'waiting for a destination'}<Hourglass size={16} class="shrink-0 text-warning-400" />
	{:else if r.status === 'queued'}<Loader size={16} class="shrink-0 animate-spin text-neutral-500" />
	{:else if r.status === 'skipped'}<CircleSlash size={16} class="shrink-0 text-neutral-500" />
	{:else}<span class="h-2 w-2 shrink-0 rounded-full {r.note?.startsWith('already') ? 'bg-neutral-500' : 'bg-success-500'}"></span>{/if}
	{#if r.item}<span class="h-10 w-10 shrink-0 rounded-lg bg-gradient-to-br from-neutral-500 to-neutral-800" title="primary photo"></span>{/if}
	<div class="min-w-0 flex-1">
		<div class="truncate text-body-sm {r.status === 'undone' ? 'line-through' : ''} text-neutral-100">{r.item?.name ?? r.raw}</div>
		<div class="truncate text-caption {special ? 'text-warning-400' : 'text-neutral-500'}">
			{#if r.status === 'queued'}{r.note ?? 'queued'}{:else if r.status === 'skipped'}{r.note}{:else}{showDest && r.dest ? `→ ${destLabel(r.dest)} · ${r.note}` : r.note}{/if}
		</div>
	</div>
	{#if r.status === 'done' && !r.note?.startsWith('already')}
		<button class="flex items-center gap-1 rounded-full border border-neutral-700 px-2.5 py-1 text-caption text-neutral-300" onclick={() => ps.undo(r)}><Undo2 size={13} /> Undo</button>
	{:else if r.status === 'skipped' && r.code}
		<button class="rounded-full border border-neutral-700 px-2.5 py-1 text-caption text-neutral-300" onclick={() => { ps.stack = ps.stack.filter((s) => s.kind !== 'move'); ps.global(r.code!, false); }}>Open</button>
	{/if}
</div>
