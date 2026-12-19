<script lang="ts">
	// PROTOTYPE move task B: the viewfinder is the task. Destination chip on the camera, the last
	// result as a big card under it, the rest of the log compact below.
	import { ChevronDown, CameraOff, Undo2, ScanLine } from 'lucide-svelte';
	import { ps, destLabel } from './state.svelte';
	import Viewfinder from './Viewfinder.svelte';
	import LogRow from './LogRow.svelte';
	import Ble from './Ble.svelte';
	const last = $derived(ps.log.find((r) => r.status !== 'queued'));
	const rest = $derived(ps.log.filter((r) => r !== last));
</script>

{#snippet destChip()}
	<button class="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-body-sm font-medium shadow-lg {ps.dest ? (ps.dest.kind === 'lend' ? 'bg-warning-500 text-black' : ps.dest.kind === 'gone' ? 'bg-neutral-200 text-black' : 'bg-primary-600 text-white') : 'bg-black/70 text-neutral-200'}" onclick={() => (ps.destPicker = true)}>
		→ {ps.dest ? destLabel(ps.dest) : 'Scan a location first'} <ChevronDown size={14} />
	</button>
{/snippet}

<div class="-mx-4 -mt-4">
	{#if ps.taskCamera}
		<Viewfinder h="h-[42vh] rounded-none">
			<div class="absolute inset-x-0 top-2 flex justify-center">{@render destChip()}</div>
			{#if ps.toasts.findLast((t) => t.open)}
				{@const t = ps.toasts.findLast((x) => x.open)!}
				<div class="absolute inset-x-3 top-14 flex items-center gap-2 rounded-xl bg-black/85 px-3 py-2 text-body-sm text-warning-300">
					<span class="flex-1">{t.msg}</span>
					<button class="rounded-full bg-neutral-700 px-2.5 py-0.5 text-neutral-100" onclick={() => t.open?.()}>Open</button>
				</div>
			{/if}
			<div class="absolute right-2 bottom-2 flex items-center gap-1.5">
				{#if ps.queued}<span class="rounded-full bg-black/70 px-2 py-0.5 text-caption text-white">{ps.queued} queued</span>{/if}
				<button class="rounded-full bg-black/70 p-2 text-white" aria-label="Camera off" onclick={() => (ps.taskCamera = false)}><CameraOff size={16} /></button>
			</div>
		</Viewfinder>
	{:else}
		<div class="flex items-center gap-2 border-b border-neutral-800 bg-neutral-900 px-4 py-3">
			<ScanLine size={18} class="text-neutral-400" />
			<span class="flex-1 text-body-sm text-neutral-300">Scanner only</span>
			<Ble label />
		</div>
		<div class="flex justify-center py-3">{@render destChip()}</div>
	{/if}
</div>

<div class="mt-3">
	{#if last}
		<div class="rounded-2xl border p-3 {last.status === 'done' && !last.note?.startsWith('already') ? 'border-success-500/40 bg-success-500/5' : 'border-neutral-700 bg-neutral-900'}">
			<div class="text-xxs uppercase tracking-widest text-neutral-500">Last scan</div>
			<div class="text-h4 text-neutral-100 {last.status === 'undone' ? 'line-through opacity-50' : ''}">{last.item?.name ?? last.raw}</div>
			<div class="text-body-sm text-neutral-400">{last.dest ? '→ ' + destLabel(last.dest) + ' · ' : ''}{last.note}</div>
			{#if last.status === 'done'}<button class="mt-2 flex items-center gap-1 rounded-full border border-neutral-600 px-3 py-1 text-caption text-neutral-200" onclick={() => ps.undo(last)}><Undo2 size={13} /> Undo</button>{/if}
		</div>
	{:else}
		<p class="py-4 text-center text-body-sm text-neutral-500">Scan a location code, then the items that go there.</p>
	{/if}
	{#if rest.length}
		<div class="mt-3 divide-y divide-neutral-800">{#each rest as r (r.id)}<LogRow {r} compact />{/each}</div>
	{/if}
</div>
