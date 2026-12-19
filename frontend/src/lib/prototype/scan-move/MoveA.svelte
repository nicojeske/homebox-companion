<script lang="ts">
	// PROTOTYPE move task A: a destination card over the log, camera as a collapsible strip.
	import { MapPin, Handshake, Archive, Camera, ChevronDown, Undo2 } from 'lucide-svelte';
	import { ps } from './state.svelte';
	import Viewfinder from './Viewfinder.svelte';
	import LogRow from './LogRow.svelte';
	const d = $derived(ps.dest);
	const moved = $derived(ps.log.filter((r) => r.status === 'done').length);
</script>

<div class="space-y-3">
	<button class="w-full rounded-2xl border-2 p-4 text-left {d ? (d.kind === 'loc' ? 'border-primary-500/50 bg-primary-500/10' : d.kind === 'lend' ? 'border-warning-500/50 bg-warning-500/10' : 'border-neutral-500 bg-neutral-800') : 'border-dashed border-neutral-700'}" onclick={() => (ps.destPicker = true)}>
		<div class="text-xxs uppercase tracking-widest text-neutral-400">Scanned items go to</div>
		{#if !d}
			<div class="mt-1 text-h4 text-neutral-300">Scan a location code</div>
			<div class="text-caption text-neutral-500">or tap to pick a location, Lend to… or Gone</div>
		{:else if d.kind === 'loc'}
			<div class="mt-1 flex items-center gap-2 text-h3 text-neutral-100"><MapPin size={22} /> {d.loc.path}</div>
		{:else if d.kind === 'lend'}
			<div class="mt-1 flex items-center gap-2 text-h3 text-warning-300"><Handshake size={22} /> Lend to {d.to}</div>
			<div class="text-caption text-neutral-400">since today{d.due ? ` · due back ${d.due}` : ''} · items keep their place</div>
		{:else}
			<div class="mt-1 flex items-center gap-2 text-h3 text-neutral-100"><Archive size={22} /> Gone · {d.reason}</div>
		{/if}
		{#if d}<div class="mt-1 text-caption text-neutral-500">Scan another location to switch · tap to change</div>{/if}
	</button>

	<div class="rounded-2xl border border-neutral-800 bg-neutral-900">
		<button class="flex w-full items-center gap-2 p-3 text-body-sm text-neutral-300" onclick={() => (ps.taskCamera = !ps.taskCamera)}>
			<Camera size={16} /> <span class="flex-1 text-left">Camera {ps.taskCamera ? 'on, keeps reading' : 'off · BLE scanner only'}</span>
			{#if ps.queued}<span class="rounded-full bg-neutral-700 px-2 text-caption text-neutral-200">{ps.queued} queued</span>{/if}
			<ChevronDown size={16} class="transition-transform {ps.taskCamera ? 'rotate-180' : ''}" />
		</button>
		{#if ps.taskCamera}<div class="px-3 pb-3"><Viewfinder h="h-36" /></div>{/if}
	</div>

	<div class="flex items-center justify-between pt-1">
		<span class="text-caption text-neutral-500">{moved} done this session</span>
		{#if moved}<button class="flex items-center gap-1 text-caption text-neutral-300" onclick={() => ps.undoLast()}><Undo2 size={13} /> Undo last</button>{/if}
	</div>
	<div class="space-y-1.5">
		{#each ps.log as r (r.id)}<LogRow {r} />{:else}<p class="py-6 text-center text-caption text-neutral-600">Scanned items show up here, newest first.</p>{/each}
	</div>
</div>
