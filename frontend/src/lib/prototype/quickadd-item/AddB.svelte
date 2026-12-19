<script lang="ts">
	/**
	 * PROTOTYPE quick-add variant B, "Camera-led". On touch the screen IS the camera: a live
	 * viewfinder fills the top, reads codes continuously and its shutter takes photos. The form is a
	 * sheet underneath that grows as facts arrive (collapsed: name, location, tag, Save; pull up for
	 * the rest). Saving doesn't leave the camera: a slim "Saved" bar slides in and the next item can
	 * start right away (made for filling a shelf). On mouse devices the camera becomes a big drop zone.
	 */
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { Camera, ImagePlus, Printer, MapPin, ChevronUp, Loader2, Check, X, Tag, Barcode, Sparkles } from 'lucide-svelte';
	import { qa, MORE_FIELDS, FIELD_LABEL, SOURCE_LABEL } from './state.svelte';
	import Alt from './Alt.svelte';
	import Photo from './Photo.svelte';
	let expanded = $state(false);
	let lastSaved = $state<{ name: string; location: string; assetId: string; hints: string[] } | null>(null);
	const input = 'w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-neutral-100 placeholder:text-neutral-500';

	// B never shows a separate confirmation screen: it keeps the camera and shows a bar.
	$effect(() => {
		if (qa.saved) {
			lastSaved = qa.saved;
			qa.addAnother();
			expanded = false;
		}
	});
</script>

<svelte:window onpaste={() => !qa.touch && qa.addPhoto('pasted')} />

{#if lastSaved}
	<div class="mb-3 flex items-center gap-3 rounded-xl border border-success-500/30 bg-success-500/10 px-3 py-2 text-body-sm">
		<Check size={18} class="text-success-500" />
		<span class="min-w-0 flex-1 truncate text-neutral-100">Saved <b>{lastSaved.name}</b>{#if lastSaved.hints.length}<span class="text-warning-400"> · {lastSaved.hints.join(', ')}</span>{/if}</span>
		<a href="/prototype-qa/item?variant=B" class="text-primary-300">Open</a>
		<button class="text-neutral-500" onclick={() => (lastSaved = null)} aria-label="Dismiss"><X size={16} /></button>
	</div>
{/if}
{#if qa.draftBanner || qa.presetAsk}
	<div class="mb-3 flex items-center gap-2 rounded-xl bg-primary-500/10 px-3 py-2 text-body-sm text-primary-200">
		<span class="flex-1">{qa.presetAsk ? 'Tag 001-298 scanned while a draft is open.' : 'Draft restored.'}</span>
		{#if qa.presetAsk}
			<button class="rounded-lg bg-neutral-800 px-3 py-1" onclick={() => { qa.replace('assetId', '001-298', 'scan'); qa.presetAsk = null; }}>Add to draft</button>
			<button class="rounded-lg bg-primary-600 px-3 py-1 text-white" onclick={() => qa.setPreset('tag', false)}>Start new</button>
		{:else}<button class="text-primary-300" onclick={() => qa.reset(true)}>Discard</button>{/if}
	</div>
{/if}

<div class="lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-6">
	<!-- Camera / drop zone -->
	<section class="relative">
		{#if qa.touch}
			<div class="relative -mx-4 aspect-[3/4] overflow-hidden bg-gradient-to-b from-neutral-800 to-black sm:mx-0 sm:rounded-3xl lg:aspect-[4/3]">
				<div class="absolute inset-x-10 top-1/4 h-1/3 rounded-2xl border-2 border-white/30"></div>
				<p class="absolute inset-x-0 top-4 text-center text-caption text-white/70">Point at the thing, its barcode or a tag</p>
				<!-- live facts float over the camera -->
				<div class="absolute inset-x-3 top-12 flex flex-wrap gap-1.5">
					{#if qa.lookup === 'running'}<span class="flex items-center gap-1 rounded-full bg-sky-500/80 px-2.5 py-1 text-caption text-white"><Loader2 size={12} class="animate-spin" /> Looking up barcode</span>{/if}
					{#if qa.lookup === 'found' && qa.preview}<span class="flex items-center gap-1 rounded-full bg-sky-600/90 px-2.5 py-1 text-caption text-white"><Barcode size={12} /> {qa.preview.title}</span>{/if}
					{#if qa.lookup === 'none' || qa.lookup === 'limit'}<span class="rounded-full bg-neutral-700/90 px-2.5 py-1 text-caption text-white">{qa.lookup === 'none' ? 'Not found' : 'Lookup limit'} · barcode kept</span>{/if}
					{#if qa.ai === 'running'}<span class="flex items-center gap-1 rounded-full bg-fuchsia-600/80 px-2.5 py-1 text-caption text-white"><Sparkles size={12} /> AI looking…</span>{/if}
					{#if qa.f.assetId.value}<span class="flex items-center gap-1 rounded-full bg-success-600/90 px-2.5 py-1 font-mono text-caption text-white"><Tag size={12} /> {qa.f.assetId.value}</span>{/if}
				</div>
				<div class="absolute inset-x-0 bottom-4 flex items-end justify-between px-4">
					<div class="flex -space-x-3">
						{#each qa.photos as p (p.id)}<button onclick={() => qa.removePhoto(p.id)} class="ring-2 ring-black" aria-label="Remove photo"><Photo hue={p.hue} cls="h-12 w-12" /></button>{/each}
					</div>
					<button class="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-white/20" onclick={() => qa.addPhoto()} aria-label="Take photo"><Camera size={26} class="text-white" /></button>
					<button class="flex items-center gap-1 rounded-full bg-black/60 px-3 py-2 text-caption text-white disabled:opacity-50" disabled={qa.printing} onclick={() => qa.printTag()}><Printer size={14} /> Print tag</button>
				</div>
			</div>
		{:else}
			<button class="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-neutral-700 text-neutral-400 hover:border-primary-500" onclick={() => qa.addPhoto('file')}>
				<ImagePlus size={36} /><span class="text-body">Drop photos here</span><span class="text-caption text-neutral-500">or paste (Ctrl+V), or click to choose files</span>
			</button>
			<div class="mt-2 flex flex-wrap gap-2">{#each qa.photos as p, i (p.id)}<Photo hue={p.hue} label={i ? p.label : 'primary'} />{/each}</div>
			{#if qa.preview}<p class="mt-2 text-caption text-sky-300">Lookup: {qa.preview.title} (stock image not attached)</p>{/if}
		{/if}
		{#if qa.goneInfo}<p class="mt-2 rounded-lg bg-neutral-800 px-3 py-2 text-caption text-neutral-300">{qa.goneInfo}</p>{/if}
	</section>

	<!-- Form sheet -->
	<section class="relative z-10 -mx-4 -mt-6 rounded-t-3xl border-t border-neutral-700 bg-neutral-900 px-4 pb-4 pt-2 sm:mx-0 lg:m-0 lg:rounded-3xl lg:border lg:p-5">
		<button class="mx-auto mb-2 flex items-center gap-1 text-caption text-neutral-500 lg:hidden" onclick={() => (expanded = !expanded)}>
			<span class="h-1 w-10 rounded-full bg-neutral-600"></span><ChevronUp size={14} class="transition {expanded ? 'rotate-180' : ''}" />
		</button>
		<input class="w-full bg-transparent text-h3 text-neutral-100 placeholder:text-neutral-600 focus:outline-none" placeholder="Name it, or take a photo" value={qa.f.name.value} oninput={(e) => qa.type('name', e.currentTarget.value)} />
		<div class="flex items-center gap-2"><Alt k="name" /><Alt k="name" chip={false} /></div>

		<div class="mt-3 flex flex-wrap gap-2">
			<button class="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-body-sm {qa.f.location.value ? 'border-neutral-700 text-neutral-200' : 'border-error-500/50 text-error-400'}" onclick={() => qa.scanLocation()}>
				<MapPin size={14} />{qa.f.location.value || 'Location needed'}
				{#if qa.f.location.source && qa.f.location.source !== 'you'}<span class="text-xxs text-neutral-500">{SOURCE_LABEL[qa.f.location.source]}</span>{/if}
			</button>
			{#if qa.touch}
				<span class="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-body-sm {qa.f.assetId.value ? 'border-success-500/40 font-mono text-success-500' : 'border-dashed border-neutral-700 text-neutral-500'}"><Tag size={14} />{qa.f.assetId.value || 'no tag yet'}</span>
			{:else}
				<input class="w-40 rounded-full border border-neutral-700 bg-transparent px-3 py-1.5 font-mono text-body-sm text-neutral-200" placeholder="Tag number" value={qa.f.assetId.value} onchange={(e) => qa.typeAssetId(e.currentTarget.value)} />
				<button class="flex items-center gap-1 rounded-full border border-neutral-700 px-3 py-1.5 text-body-sm text-neutral-200" onclick={() => qa.printTag()}><Printer size={14} /> Print tag</button>
			{/if}
			<span class="flex items-center rounded-full border border-neutral-700 text-body-sm text-neutral-200">
				<button class="px-2.5 py-1.5" onclick={() => qa.type('quantity', String(Math.max(1, +(qa.f.quantity.value || 1) - 1)))}>−</button>×{qa.f.quantity.value || 1}<button class="px-2.5 py-1.5" onclick={() => qa.type('quantity', String(+(qa.f.quantity.value || 1) + 1))}>+</button>
			</span>
		</div>

		{#if expanded || qa.wide}
			<div class="mt-4 grid grid-cols-2 gap-x-3 gap-y-2">
				{#each MORE_FIELDS as k (k)}
					<div class={k === 'description' || k === 'notes' ? 'col-span-2' : ''}>
						<div class="flex items-center justify-between"><label class="text-xxs uppercase tracking-wide text-neutral-500" for="b-{k}">{FIELD_LABEL[k]}</label><Alt {k} /></div>
						<input id="b-{k}" class={input} value={qa.f[k].value} oninput={(e) => qa.type(k, e.currentTarget.value)} />
						<Alt {k} chip={false} />
					</div>
				{/each}
			</div>
		{:else if qa.filledMore.length}
			<button class="mt-3 text-caption text-neutral-500" onclick={() => (expanded = true)}>+ {qa.filledMore.map((k) => FIELD_LABEL[k]).join(', ')}</button>
		{/if}
		{#if qa.errors.length}<p class="mt-2 text-body-sm text-error-400">{qa.errors.join(' ')}</p>{/if}
		<button class="mt-4 w-full rounded-2xl bg-primary-600 py-3.5 font-medium text-white disabled:opacity-40" disabled={!qa.canSave} onclick={() => qa.save()}>Save{qa.touch ? ' · next item' : ''}</button>
	</section>
</div>
