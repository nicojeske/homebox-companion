<script lang="ts">
	/**
	 * PROTOTYPE onboarding C, "Triage + tag step": a camera-first capture (big viewfinder, film
	 * strip), then Review split into "Needs you" (blockers resolved inline) / "Ready" (compact rows) /
	 * "Left out", then a separate Tags step: print all in list order or scan spares down a sticking
	 * list. Submit all sits on the Tags step (Skip tags is allowed).
	 */
	import { MapPin, ScanLine, X, Printer, Undo2, TriangleAlert, ChevronRight, Check, Clock, Sparkles } from 'lucide-svelte';
	import { ps, fmtAid } from './state.svelte';
	import Thumb from './Thumb.svelte';
	import DoneState from './DoneState.svelte';
	import LocPicker from './LocPicker.svelte';

	const steps = ['location', 'capture', 'review', 'tags'] as const;
	const recents = ['gar-s2', 'gar-s3', 'kit-p', 'off-d'];
	const needs = $derived(ps.included.filter((d) => ps.blocker(d)));
	const ready = $derived(ps.included.filter((d) => !ps.blocker(d)));
	const target = $derived(ps.scanTarget());
	let finding = $state(false);
</script>

{#if ps.step !== 'done'}
	<div class="mb-4 flex items-center gap-1 text-xxs uppercase tracking-wide">
		{#each steps as s, i (s)}
			<span class="rounded-full px-2 py-0.5 {ps.step === s ? 'bg-primary-600 text-white' : steps.indexOf(ps.step as (typeof steps)[number]) > i ? 'text-primary-300' : 'text-neutral-600'}">{s}</span>
			{#if i < steps.length - 1}<ChevronRight size={12} class="text-neutral-700" />{/if}
		{/each}
	</div>
{/if}

{#if ps.step === 'location'}
	<h2 class="mb-1 text-h3 text-neutral-100">Scan a shelf</h2>
	<div class="mb-4 flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-warning-500/50 py-8 text-warning-300">
		<ScanLine size={36} />
		<span class="font-medium">Scan the shelf's location code</span>
		<span class="text-caption text-warning-300/70">or pick one below</span>
	</div>
	<div class="flex flex-wrap gap-2">
		{#each recents as r (r)}
			<button class="flex items-center gap-1.5 rounded-full border border-neutral-700 px-3 py-1.5 text-body-sm text-neutral-200 {r === ps.obLoc ? 'border-primary-500 bg-primary-500/10' : ''}" onclick={() => { ps.obLoc = r; ps.step = 'capture'; }}><Clock size={13} class="text-neutral-500" /> {ps.loc(r)?.name}<span class="text-neutral-500">· {ps.loc(ps.loc(r)?.parent ?? null)?.name}</span></button>
		{/each}
		<button class="rounded-full px-3 py-1.5 text-body-sm text-primary-400" onclick={() => (ps.locPicker = true)}>Other…</button>
	</div>
	<LocPicker open={ps.locPicker} title="Scan a shelf in…" onclose={() => (ps.locPicker = false)} onpick={(id) => { ps.obLoc = id; ps.locPicker = false; ps.step = 'capture'; }} />
{:else if ps.step === 'capture'}
	<div class="-mx-4 bg-black lg:mx-0 lg:mt-0 lg:rounded-2xl">
		<div class="flex items-center gap-2 px-3 py-2 text-caption text-neutral-300"><MapPin size={13} class="text-primary-400" /> <span class="flex-1 truncate">{ps.path(ps.obLoc)}</span><button class="text-primary-400" onclick={() => (ps.step = 'location')}>Change</button></div>
		<div class="relative mx-3 flex aspect-[3/4] max-h-[52dvh] items-center justify-center rounded-xl bg-gradient-to-br from-neutral-800 to-neutral-900 text-caption text-neutral-500">
			camera preview
			<span class="absolute inset-6 rounded-lg border border-white/20"></span>
		</div>
		<div class="flex items-center gap-3 p-3">
			<div class="flex flex-1 gap-1.5 overflow-x-auto">
				{#each ps.photos as p (p.id)}
					<button class="relative shrink-0" onclick={() => ps.removePhoto(p.id)} aria-label="Remove photo"><Thumb hue={p.hue} size={44} /><X size={12} class="absolute right-0.5 top-0.5 rounded-full bg-black/70 text-white" /></button>
				{/each}
				{#if !ps.photos.length}<span class="self-center text-caption text-neutral-500">No photos yet</span>{/if}
			</div>
			<button class="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white ring-4 ring-white/30" aria-label="Take photo" onclick={() => ps.takePhoto()}></button>
			<button class="flex shrink-0 flex-col items-center rounded-xl bg-primary-600 px-3 py-2 text-caption font-medium text-white disabled:opacity-40" disabled={!ps.photos.length || finding} onclick={() => { finding = true; ps.analyseAll(); setTimeout(() => (finding = false), 2500); }}><Sparkles size={16} />{finding ? '…' : `Find ${ps.photos.length}`}</button>
		</div>
	</div>
{:else if ps.step === 'review'}
	<h2 class="mb-3 text-h3 text-neutral-100">{ps.included.length} items for {ps.loc(ps.obLoc)?.name}</h2>
	{#if needs.length}
		<section class="mb-4">
			<h3 class="mb-2 flex items-center gap-1.5 text-caption font-semibold uppercase tracking-wide text-error-300"><TriangleAlert size={14} /> Needs you · {needs.length}</h3>
			<div class="flex flex-col gap-2">
				{#each needs as d (d.id)}
					{@const dupItem = d.dup ? ps.item(d.dup.itemId) : undefined}
					<div class="rounded-xl border border-error-500/40 bg-neutral-900 p-3">
						{#if ps.blocker(d) === 'Likely duplicate' && dupItem}
							<div class="mb-2 text-caption text-error-300">Likely duplicate · {d.dup?.why}</div>
							<div class="mb-3 grid grid-cols-2 gap-2 text-center text-body-sm">
								<div><Thumb hue={d.hue} size={200} cls="!w-full !h-auto aspect-[4/3]" /><div class="mt-1 text-neutral-100">{d.name}</div><div class="text-caption text-neutral-500">new, this shelf</div></div>
								<div><Thumb hue={dupItem.hue} size={200} cls="!w-full !h-auto aspect-[4/3]" /><div class="mt-1 text-neutral-100">{dupItem.name}</div><div class="text-caption text-neutral-500">{ps.path(dupItem.loc)} · {fmtAid(dupItem.aid)}</div></div>
							</div>
							<div class="flex gap-2">
								<button class="flex-1 rounded-lg bg-neutral-800 py-2 text-body-sm text-neutral-100" onclick={() => ps.resolveDup(d.id, 'have it')}>Same thing · leave out</button>
								<button class="flex-1 rounded-lg bg-neutral-800 py-2 text-body-sm text-neutral-100" onclick={() => ps.resolveDup(d.id, 'another')}>Another one</button>
							</div>
						{:else}
							<div class="flex items-center gap-3">
								<Thumb hue={d.hue} size={56} />
								<div class="flex-1">
									<div class="mb-1 text-caption text-error-300">No name · AI saw “{d.description}”</div>
									<input class="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-body-sm text-neutral-100" placeholder="Name it" bind:value={d.name} />
								</div>
								<button class="text-neutral-500" aria-label="Leave out" onclick={() => ps.setInclude(d.id, false)}><X size={18} /></button>
							</div>
						{/if}
					</div>
				{/each}
			</div>
		</section>
	{/if}
	<section>
		<h3 class="mb-2 flex items-center gap-1.5 text-caption font-semibold uppercase tracking-wide text-success-400"><Check size={14} /> Ready · {ready.length}</h3>
		<div class="divide-y divide-neutral-800 rounded-xl border border-neutral-800 bg-neutral-900">
			{#each ready as d (d.id)}
				<div class="flex items-center gap-3 px-3 py-2 {ps.touch && target?.id === d.id ? 'bg-warning-500/10' : ''}">
					<button class="flex min-w-0 flex-1 items-center gap-3 text-left" onclick={() => (ps.formOpen = d.id)}>
						<Thumb hue={d.hue} size={36} />
						<span class="min-w-0 flex-1 truncate text-body-sm text-neutral-100">{d.name}{#if d.loc}<span class="ml-1 text-caption text-primary-400">→ {ps.loc(d.loc)?.name}</span>{/if}</span>
						{#if d.aid}<span class="font-mono text-caption text-neutral-300">{fmtAid(d.aid)}</span>{/if}
						{#if ps.touch && target?.id === d.id}<ScanLine size={14} class="text-warning-400" />{/if}
					</button>
					<button class="text-neutral-600 hover:text-neutral-200" aria-label="Leave out" onclick={() => ps.setInclude(d.id, false)}><X size={16} /></button>
				</div>
			{/each}
		</div>
	</section>
	{#if ps.leftOut.length}
		<section class="mt-4">
			<h3 class="mb-2 text-caption font-semibold uppercase tracking-wide text-neutral-500">Left out · {ps.leftOut.length}</h3>
			{#each ps.leftOut as d (d.id)}
				<div class="flex items-center gap-2 py-1.5 text-body-sm text-neutral-500"><Thumb hue={d.hue} size={24} /><span class="flex-1 truncate line-through">{d.name || 'Unnamed'}</span><button class="flex items-center gap-1 text-primary-400" onclick={() => ps.setInclude(d.id, true)}><Undo2 size={13} /> Put back</button></div>
			{/each}
		</section>
	{/if}
	<div class="fixed inset-x-0 bottom-16 z-40 border-t border-neutral-800 bg-neutral-950/95 p-3 lg:bottom-0 lg:pl-64">
		<div class="mx-auto max-w-2xl">
			<button class="flex w-full items-center justify-center gap-2 rounded-xl bg-primary-600 py-3 font-medium text-white disabled:opacity-40" disabled={!!needs.length || !ps.included.length} onclick={() => { ps.step = 'tags'; ps.current = ps.untagged[0]?.id ?? null; }}>
				{needs.length ? `${needs.length} need you first` : `Next: tags for ${ps.included.length}`} <ChevronRight size={18} />
			</button>
		</div>
	</div>
{:else if ps.step === 'tags'}
	<h2 class="text-h3 text-neutral-100">Tag them</h2>
	<p class="mb-3 text-body-sm text-neutral-400">{ps.untagged.length ? `${ps.untagged.length} without a tag. Print them in this order, or ${ps.touch ? 'scan spares' : 'type numbers'} one by one.` : 'Every item has a tag. Stick them on, then submit.'}</p>
	{#if ps.untagged.length}
		<button class="mb-4 flex w-full items-center justify-center gap-2 rounded-xl border border-primary-500 bg-primary-500/10 py-3 text-primary-200" onclick={() => ps.printTags()}><Printer size={18} /> Print {ps.untagged.length} tags · {Math.ceil(ps.untagged.length / 2)} row{Math.ceil(ps.untagged.length / 2) === 1 ? '' : 's'} of two</button>
	{/if}
	<div class="flex flex-col gap-1.5">
		{#each ps.included as d, i (d.id)}
			<div class="flex items-center gap-3 rounded-xl border p-2.5 {ps.touch && target?.id === d.id ? 'border-warning-500 bg-warning-500/10' : 'border-neutral-800 bg-neutral-900'}">
				<span class="w-5 text-center text-caption text-neutral-600">{i + 1}</span>
				<Thumb hue={d.hue} size={48} />
				<span class="min-w-0 flex-1 truncate text-body-sm text-neutral-100">{d.name}</span>
				{#if d.aid}
					<span class="text-right font-mono leading-tight text-neutral-100"><span class="block text-caption">{fmtAid(d.aid).slice(0, 3)}</span><span class="block text-h3 underline">{fmtAid(d.aid).slice(4)}</span></span>
				{:else if ps.touch && target?.id === d.id}
					<span class="flex items-center gap-1 text-caption text-warning-300"><ScanLine size={14} /> scan a spare</span>
				{:else}
					<button class="text-caption text-neutral-500" onclick={() => (ps.current = d.id)}>{ps.touch ? 'scan here' : 'type…'}</button>
				{/if}
			</div>
		{/each}
	</div>
	<div class="fixed inset-x-0 bottom-16 z-40 border-t border-neutral-800 bg-neutral-950/95 p-3 lg:bottom-0 lg:pl-64">
		<div class="mx-auto flex max-w-2xl gap-2">
			<button class="rounded-xl border border-neutral-700 px-4 py-3 text-body-sm text-neutral-300" onclick={() => (ps.step = 'review')}>Back</button>
			<button class="flex-1 rounded-xl bg-primary-600 py-3 font-medium text-white" onclick={() => ps.submitAll()}>Submit all {ps.included.length}{ps.untagged.length ? ` · ${ps.untagged.length} untagged` : ''}</button>
		</div>
	</div>
{:else}
	<DoneState />
{/if}
