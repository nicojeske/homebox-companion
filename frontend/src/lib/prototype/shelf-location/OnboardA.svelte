<script lang="ts">
	/**
	 * PROTOTYPE onboarding A, "Steps": Location → Capture → Review → Done as pushed screens with a
	 * step bar. Review is one card list; one card is the explicit scan target and the target moves to
	 * the next untagged card after each tag scan. Sticky bottom bar: Print tags · Submit all.
	 */
	import { Camera, MapPin, ScanLine, Sparkles, X, Printer, Clock, Undo2 } from 'lucide-svelte';
	import { ps } from './state.svelte';
	import Thumb from './Thumb.svelte';
	import DraftCard from './DraftCard.svelte';
	import DoneState from './DoneState.svelte';
	import LocPicker from './LocPicker.svelte';

	const steps = ['location', 'capture', 'review'] as const;
	const recents = ['gar-s2', 'gar-s3', 'kit-p', 'off-d'];
	const target = $derived(ps.scanTarget());
	let analysing = $state(false);
</script>

{#if ps.step !== 'done'}
	<ol class="mb-4 flex gap-1.5">
		{#each steps as s, i (s)}
			<li class="flex-1">
				<div class="h-1 rounded-full {steps.indexOf(ps.step as (typeof steps)[number]) >= i ? 'bg-primary-500' : 'bg-neutral-800'}"></div>
				<div class="mt-1 text-xxs uppercase tracking-wide {ps.step === s ? 'text-primary-300' : 'text-neutral-500'}">{i + 1} · {s}</div>
			</li>
		{/each}
	</ol>
{/if}

{#if ps.step === 'location'}
	<h2 class="text-h3 text-neutral-100">Where are you scanning?</h2>
	<p class="mb-4 text-body-sm text-neutral-400">Everything on this shelf goes here. You can change single items in Review.</p>
	<button class="mb-3 flex w-full items-center gap-3 rounded-xl border-2 border-primary-500 bg-primary-500/10 p-4 text-left" onclick={() => (ps.step = 'capture')}>
		<MapPin size={22} class="text-primary-300" />
		<span class="flex-1"><span class="block text-caption text-primary-300">Last used</span><span class="block font-medium text-neutral-100">{ps.path(ps.obLoc)}</span></span>
		<span class="rounded-lg bg-primary-600 px-3 py-1.5 text-body-sm text-white">Continue</span>
	</button>
	<div class="mb-3 flex items-center gap-2 rounded-xl border border-dashed border-warning-500/50 p-3 text-body-sm text-warning-300"><ScanLine size={18} /> Scan a location code to use that one</div>
	<div class="mb-1 text-caption text-neutral-500">Recent</div>
	{#each recents as r (r)}
		<button class="flex w-full items-center gap-2 border-b border-neutral-800 py-3 text-left text-body-sm text-neutral-200" onclick={() => { ps.obLoc = r; ps.step = 'capture'; }}><Clock size={15} class="text-neutral-500" /> {ps.path(r)}</button>
	{/each}
	<button class="mt-3 text-body-sm text-primary-400" onclick={() => (ps.locPicker = true)}>Pick another location…</button>
	<LocPicker open={ps.locPicker} title="Scan a shelf in…" onclose={() => (ps.locPicker = false)} onpick={(id) => { ps.obLoc = id; ps.locPicker = false; ps.step = 'capture'; }} />
{:else if ps.step === 'capture'}
	<button class="mb-3 flex w-full items-center gap-2 rounded-lg bg-neutral-900 px-3 py-2 text-left text-body-sm text-neutral-300" onclick={() => (ps.step = 'location')}><MapPin size={15} class="text-primary-400" /> <span class="flex-1 truncate">{ps.path(ps.obLoc)}</span><span class="text-primary-400">Change</span></button>
	<h2 class="text-h3 text-neutral-100">Photograph the shelf</h2>
	<p class="mb-4 text-body-sm text-neutral-400">One photo can hold several things. Add close-ups for labels and serial plates.</p>
	<div class="grid grid-cols-3 gap-2">
		{#each ps.photos as p, i (p.id)}
			<div class="relative">
				<Thumb hue={p.hue} size={200} cls="!w-full !h-auto aspect-square" />
				<span class="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 text-xxs text-white">{i + 1}</span>
				<button class="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white" aria-label="Remove photo" onclick={() => ps.removePhoto(p.id)}><X size={14} /></button>
			</div>
		{/each}
		<button class="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-neutral-700 text-caption text-neutral-400" onclick={() => ps.takePhoto()}><Camera size={26} /> Take photo</button>
	</div>
	<div class="fixed inset-x-0 bottom-16 z-40 border-t border-neutral-800 bg-neutral-950/95 p-3 lg:bottom-0 lg:pl-64">
		<div class="mx-auto max-w-2xl">
			<button class="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-600 py-3 font-medium text-white disabled:opacity-40" disabled={!ps.photos.length || analysing} onclick={() => { analysing = true; ps.analyseAll(); setTimeout(() => (analysing = false), 2500); }}>
				<Sparkles size={18} /> {analysing ? 'Finding items…' : `Find items in ${ps.photos.length} photo${ps.photos.length === 1 ? '' : 's'}`}
			</button>
		</div>
	</div>
{:else if ps.step === 'review'}
	<div class="mb-3 flex items-baseline gap-2">
		<h2 class="flex-1 text-h3 text-neutral-100">{ps.included.length} items</h2>
		<button class="text-body-sm text-primary-400" onclick={() => (ps.step = 'capture')}>+ More photos</button>
	</div>
	<p class="mb-3 text-body-sm text-neutral-400">All go to <b class="text-neutral-200">{ps.path(ps.obLoc)}</b>. Tap a card to edit it, × to leave it out.</p>
	{#if ps.touch && target}
		<div class="mb-3 flex items-center gap-2 rounded-lg bg-warning-500/10 px-3 py-2 text-caption text-warning-300"><ScanLine size={14} /> A spare tag or location code goes to <b>{target.name || 'the unnamed item'}</b>, then the next untagged one</div>
	{/if}
	<div class="flex flex-col gap-2">
		{#each ps.included as d (d.id)}<DraftCard {d} target={ps.touch && target?.id === d.id} pickable />{/each}
	</div>
	{#if ps.leftOut.length}
		<details class="mt-4 text-body-sm text-neutral-400">
			<summary>Left out · {ps.leftOut.length}</summary>
			{#each ps.leftOut as d (d.id)}
				<div class="flex items-center gap-2 py-2"><Thumb hue={d.hue} size={28} /><span class="flex-1 truncate">{d.name || 'Unnamed'} <span class="text-caption text-neutral-600">· {d.leftOut === 'have it' ? 'already have it' : 'removed'}</span></span><button class="flex items-center gap-1 text-primary-400" onclick={() => ps.setInclude(d.id, true)}><Undo2 size={14} /> Put back</button></div>
			{/each}
		</details>
	{/if}
	<div class="fixed inset-x-0 bottom-16 z-40 border-t border-neutral-800 bg-neutral-950/95 p-3 lg:bottom-0 lg:pl-64">
		<div class="mx-auto flex max-w-2xl flex-col gap-1.5">
			{#if ps.blocked.length}<div class="text-center text-caption text-error-300">{ps.blocked.length} need a look before Submit all ({ps.blocked.map((d) => ps.blocker(d)).join(', ')})</div>{/if}
			<div class="flex gap-2">
				<button class="flex items-center gap-2 rounded-xl border border-neutral-700 px-4 py-3 text-neutral-200 disabled:opacity-40" disabled={!ps.untagged.length} onclick={() => ps.printTags()}><Printer size={18} /> {ps.untagged.length ? `Print ${ps.untagged.length}` : 'All tagged'}</button>
				<button class="flex-1 rounded-xl bg-primary-600 py-3 font-medium text-white disabled:opacity-40" disabled={!!ps.blocked.length || !ps.included.length} onclick={() => ps.submitAll()}>Submit all {ps.included.length}</button>
			</div>
		</div>
	</div>
{:else}
	<DoneState />
{/if}
