<script lang="ts">
	/**
	 * PROTOTYPE onboarding B, "One live page": no steps. The location card, a camera strip and the
	 * review list share one screen. Each photo is analysed as soon as it's taken and its items appear
	 * under it, grouped by photo. A spare tag scan goes to the next untagged item in list order (the
	 * same order Print uses); a location scan changes the shelf, or the open card's location.
	 */
	import { Camera, MapPin, ScanLine, Loader2, Printer, Undo2, X } from 'lucide-svelte';
	import { ps } from './state.svelte';
	import Thumb from './Thumb.svelte';
	import DraftCard from './DraftCard.svelte';
	import DoneState from './DoneState.svelte';
	import LocPicker from './LocPicker.svelte';

	const next = $derived(ps.untagged[0]);
</script>

{#if ps.step === 'done'}
	<DoneState />
{:else}
	<button class="mb-3 flex w-full items-center gap-3 rounded-xl border border-primary-500/40 bg-primary-500/10 p-3 text-left" onclick={() => (ps.locPicker = true)}>
		<MapPin size={20} class="text-primary-300" />
		<span class="min-w-0 flex-1"><span class="block text-caption text-primary-300">Shelf {ps.touch ? '· scan a location code to change' : ''}</span><span class="block truncate font-medium text-neutral-100">{ps.path(ps.obLoc)}</span></span>
		<span class="text-body-sm text-primary-400">Change</span>
	</button>
	<LocPicker open={ps.locPicker} title="Scan a shelf in…" onclose={() => (ps.locPicker = false)} onpick={(id) => { ps.obLoc = id; ps.locPicker = false; }} />

	<!-- camera strip -->
	<div class="mb-4 flex items-center gap-3 rounded-xl bg-black p-2">
		<div class="relative flex h-24 flex-1 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-neutral-800 to-neutral-900 text-caption text-neutral-500">
			camera preview
			<span class="absolute inset-3 rounded border border-white/20"></span>
		</div>
		<button class="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white text-black ring-4 ring-white/30" aria-label="Take photo" onclick={() => ps.takePhoto()}><Camera size={26} /></button>
	</div>

	{#if !ps.photos.length}
		<div class="rounded-xl border border-dashed border-neutral-700 p-6 text-center text-body-sm text-neutral-400">Take a photo of the shelf. Items show up here as soon as each photo is read. Keep going, photo by photo.</div>
	{/if}

	{#if ps.touch && next}
		<div class="mb-3 flex items-center gap-2 rounded-lg bg-warning-500/10 px-3 py-2 text-caption text-warning-300"><ScanLine size={14} /> Next spare tag goes on <b>{next.name || 'the unnamed item'}</b> (list order)</div>
	{/if}

	<div class="flex flex-col gap-4">
		{#each [...ps.photos].reverse() as p, i (p.id)}
			{@const ds = ps.drafts.filter((d) => d.photo === p.id && d.include)}
			<section>
				<div class="mb-2 flex items-center gap-2">
					<Thumb hue={p.hue} size={36} />
					<span class="flex-1 text-caption text-neutral-400">Photo {ps.photos.length - i} {#if p.analysing}<Loader2 size={12} class="ml-1 inline animate-spin" /> reading…{:else}· {ds.length} item{ds.length === 1 ? '' : 's'}{/if}</span>
					<button class="text-neutral-600" aria-label="Remove photo" onclick={() => ps.removePhoto(p.id)}><X size={16} /></button>
				</div>
				<div class="flex flex-col gap-2 border-l-2 border-neutral-800 pl-3">
					{#if p.analysing}
						<div class="h-16 animate-pulse rounded-xl bg-neutral-900"></div>
					{/if}
					{#each ds as d (d.id)}<DraftCard {d} target={ps.touch && next?.id === d.id} />{/each}
				</div>
			</section>
		{/each}
	</div>

	{#if ps.leftOut.length}
		<details class="mt-4 text-body-sm text-neutral-400">
			<summary>Left out · {ps.leftOut.length}</summary>
			{#each ps.leftOut as d (d.id)}
				<div class="flex items-center gap-2 py-2"><Thumb hue={d.hue} size={28} /><span class="flex-1 truncate">{d.name || 'Unnamed'}</span><button class="flex items-center gap-1 text-primary-400" onclick={() => ps.setInclude(d.id, true)}><Undo2 size={14} /> Put back</button></div>
			{/each}
		</details>
	{/if}

	{#if ps.drafts.length}
		<div class="fixed inset-x-0 bottom-16 z-40 border-t border-neutral-800 bg-neutral-950/95 p-3 lg:bottom-0 lg:pl-64">
			<div class="mx-auto flex max-w-2xl items-center gap-2">
				<span class="flex-1 text-caption text-neutral-400">
					{ps.included.length} items{#if ps.analysing} · reading…{/if}
					{#if ps.blocked.length}<span class="block text-error-300">{ps.blocked.length} need a look</span>{/if}
				</span>
				<button class="flex items-center gap-1.5 rounded-xl border border-neutral-700 px-3 py-2.5 text-body-sm text-neutral-200 disabled:opacity-40" disabled={!ps.untagged.length} onclick={() => ps.printTags()}><Printer size={16} /> {ps.untagged.length || ''}</button>
				<button class="rounded-xl bg-primary-600 px-5 py-2.5 font-medium text-white disabled:opacity-40" disabled={!!ps.blocked.length || ps.analysing || !ps.included.length} onclick={() => ps.submitAll()}>Submit all</button>
			</div>
		</div>
	{/if}
{/if}
