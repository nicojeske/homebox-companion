<script lang="ts">
	/**
	 * PROTOTYPE quick-add variant C, "Checklist". Besides the name, the screen is a short list of
	 * slots (Photos, Location, Asset tag, Product barcode, Quantity, Details), each with its state and
	 * where it came from. Tap a slot to open it inline (one at a time). A live footer says what's
	 * still needed and previews the hints that saving would leave. When wide, the right column shows
	 * the item card as it will look. After saving, the checklist turns into a receipt.
	 */
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { Camera, ImagePlus, Printer, MapPin, Tag, Barcode, Hash, ListPlus, CircleCheck, Circle, CircleAlert, Loader2, ChevronRight, ScanLine } from 'lucide-svelte';
	import { qa, MORE_FIELDS, FIELD_LABEL, SOURCE_LABEL, type FieldKey } from './state.svelte';
	import Alt from './Alt.svelte';
	import Photo from './Photo.svelte';
	let open = $state<string | null>(null);
	const input = 'w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-neutral-100';
	const src = (k: FieldKey) => (qa.f[k].source ? SOURCE_LABEL[qa.f[k].source!] : '');
	const hintsPreview = $derived([!qa.photos.length && 'no photo', !qa.f.assetId.value && 'not tagged'].filter(Boolean) as string[]);
	type Slot = { id: string; icon: typeof Camera; label: string; value: string; state: 'ok' | 'need' | 'empty' | 'busy'; meta: string };
	const slots: Slot[] = $derived([
		{ id: 'photos', icon: Camera, label: 'Photos', value: qa.photos.length ? `${qa.photos.length} photo${qa.photos.length > 1 ? 's' : ''}` : 'none yet', state: qa.ai === 'running' ? 'busy' : qa.photos.length ? 'ok' : 'empty', meta: qa.ai === 'running' ? 'AI looking…' : qa.ai === 'done' ? 'AI read them' : qa.ai === 'unavailable' ? 'AI unavailable' : '' },
		{ id: 'location', icon: MapPin, label: 'Location', value: qa.f.location.value || 'needed', state: qa.f.location.value ? 'ok' : 'need', meta: src('location') },
		{ id: 'tag', icon: Tag, label: 'Asset tag', value: qa.f.assetId.value || (qa.touch ? 'scan a spare tag or print' : 'type or print'), state: qa.f.assetId.value ? 'ok' : 'empty', meta: src('assetId') },
		{ id: 'barcode', icon: Barcode, label: 'Product barcode', value: qa.f.barcode.value || 'scan the EAN to look it up', state: qa.lookup === 'running' ? 'busy' : qa.f.barcode.value ? 'ok' : 'empty', meta: qa.lookup === 'found' ? 'found' : qa.lookup === 'none' ? 'not found' : qa.lookup === 'limit' ? 'daily limit' : '' },
		{ id: 'qty', icon: Hash, label: 'Quantity', value: qa.f.quantity.value || '1', state: 'ok', meta: '' },
		{ id: 'more', icon: ListPlus, label: 'Details', value: qa.filledMore.filter((k) => k !== 'barcode').map((k) => FIELD_LABEL[k]).join(', ') || 'description, maker, serial, price…', state: qa.filledMore.some((k) => k !== 'barcode') ? 'ok' : 'empty', meta: '' },
	]);
</script>

<svelte:window onpaste={() => !qa.touch && qa.addPhoto('pasted')} />

{#if qa.saved}
	<div class="mx-auto max-w-md rounded-2xl border border-neutral-700 bg-neutral-900 p-5 font-mono text-body-sm">
		<div class="mb-3 flex items-center gap-2 font-sans text-success-500"><CircleCheck size={20} /> Saved to Homebox</div>
		<div class="text-h4 font-sans text-neutral-100">{qa.saved.name}</div>
		<div class="mt-2 space-y-1 text-neutral-400">
			<div>location ... {qa.saved.location}</div>
			<div>asset id ... {qa.saved.assetId}</div>
			<div>photos ..... {qa.photos.length}</div>
		</div>
		{#each qa.saved.hints as h (h)}<div class="mt-2 flex items-center gap-1.5 font-sans text-caption text-warning-400"><CircleAlert size={14} />{h}: in Cleanup</div>{/each}
		<div class="mt-5 flex gap-2 font-sans">
			<a href="/prototype-qa/item?variant=C" class="flex-1 rounded-xl border border-neutral-700 py-3 text-center text-neutral-100">Open item</a>
			<button class="flex-1 rounded-xl bg-primary-600 py-3 text-white" onclick={() => qa.addAnother()}>Add another here</button>
		</div>
	</div>
{:else}
	{#if qa.draftBanner || qa.presetAsk}
		<div class="mb-3 flex items-center gap-2 rounded-xl bg-primary-500/10 px-3 py-2 text-body-sm text-primary-200">
			<span class="flex-1">{qa.presetAsk ? 'Tag 001-298 scanned while a draft is open.' : 'Draft restored.'}</span>
			{#if qa.presetAsk}
				<button class="rounded-lg bg-neutral-800 px-3 py-1" onclick={() => { qa.replace('assetId', '001-298', 'scan'); qa.presetAsk = null; }}>Add to draft</button>
				<button class="rounded-lg bg-primary-600 px-3 py-1 text-white" onclick={() => qa.setPreset('tag', false)}>Start new</button>
			{:else}<button class="text-primary-300" onclick={() => qa.reset(true)}>Discard</button>{/if}
		</div>
	{/if}

	<div class="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
		<section>
			<input class="w-full rounded-2xl border border-neutral-700 bg-neutral-900 px-4 py-4 text-h3 text-neutral-100 placeholder:text-neutral-600" placeholder="Name (required)" value={qa.f.name.value} oninput={(e) => qa.type('name', e.currentTarget.value)} />
			<div class="mt-1 flex items-center gap-2 px-1"><Alt k="name" /><Alt k="name" chip={false} /></div>

			<ul class="mt-4 divide-y divide-neutral-800 overflow-hidden rounded-2xl border border-neutral-800">
				{#each slots as sl (sl.id)}
					<li>
						<button class="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-neutral-900" onclick={() => (open = open === sl.id ? null : sl.id)}>
							{#if sl.state === 'ok'}<CircleCheck size={20} class="text-success-500" />
							{:else if sl.state === 'need'}<CircleAlert size={20} class="text-error-400" />
							{:else if sl.state === 'busy'}<Loader2 size={20} class="animate-spin text-fuchsia-300" />
							{:else}<Circle size={20} class="text-neutral-600" />{/if}
							<sl.icon size={16} class="text-neutral-500" />
							<span class="w-28 shrink-0 text-body-sm text-neutral-400">{sl.label}</span>
							<span class="min-w-0 flex-1 truncate text-body-sm {sl.state === 'ok' ? 'text-neutral-100' : sl.state === 'need' ? 'text-error-400' : 'text-neutral-500'} {sl.id === 'tag' && qa.f.assetId.value ? 'font-mono' : ''}">{sl.value}</span>
							{#if sl.meta}<span class="text-xxs uppercase tracking-wide text-neutral-500">{sl.meta}</span>{/if}
							<ChevronRight size={16} class="text-neutral-600 transition {open === sl.id ? 'rotate-90' : ''}" />
						</button>
						{#if open === sl.id}
							<div class="bg-neutral-900/60 px-4 pb-4 pt-1">
								{#if sl.id === 'photos'}
									<div class="flex flex-wrap gap-2">
										{#each qa.photos as p, i (p.id)}<button onclick={() => qa.removePhoto(p.id)} aria-label="Remove"><Photo hue={p.hue} label={i ? p.label : 'primary'} /></button>{/each}
										<button class="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-neutral-700 text-caption text-neutral-400" onclick={() => qa.addPhoto(qa.touch ? undefined : 'file')}>{#if qa.touch}<Camera size={20} />Take{:else}<ImagePlus size={20} />Choose / drop{/if}</button>
									</div>
								{:else if sl.id === 'location'}
									<button class="{input} text-left" onclick={() => qa.scanLocation()}>{qa.f.location.value || 'Pick…'}</button>
									{#if qa.touch}<p class="mt-1 flex items-center gap-1 text-caption text-neutral-500"><ScanLine size={12} /> or scan a location tag</p>{/if}
								{:else if sl.id === 'tag'}
									<div class="flex gap-2">
										{#if !qa.touch}<input class="{input} flex-1 font-mono" placeholder="001-…" value={qa.f.assetId.value} onchange={(e) => qa.typeAssetId(e.currentTarget.value)} />{/if}
										<button class="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-neutral-800 py-2 text-neutral-100" onclick={() => qa.printTag()}><Printer size={16} /> Print a new tag (001-{qa.nextTag})</button>
									</div>
									{#if qa.lastPrint}<button class="mt-1 text-caption text-neutral-500 underline" onclick={() => qa.reprintLast()}>Reprint last</button>{/if}
								{:else if sl.id === 'barcode'}
									{#if qa.preview}<div class="mb-2 flex items-center gap-2 text-body-sm text-sky-200"><span class="h-10 w-10 rounded bg-white/90"></span>{qa.preview.title}<span class="text-caption text-neutral-500">(stock image, not attached)</span></div>{/if}
									{#if qa.goneInfo}<p class="mb-2 text-caption text-neutral-300">{qa.goneInfo}</p>{/if}
									<input class="{input} font-mono" value={qa.f.barcode.value} oninput={(e) => qa.type('barcode', e.currentTarget.value)} placeholder="EAN / UPC" />
								{:else if sl.id === 'qty'}
									<input type="number" min="1" class="{input} w-28" value={qa.f.quantity.value || 1} oninput={(e) => qa.type('quantity', e.currentTarget.value)} />
								{:else}
									<div class="grid gap-2 sm:grid-cols-2">
										{#each MORE_FIELDS.filter((k) => k !== 'barcode') as k (k)}
											<div>
												<div class="flex justify-between"><label for="c-{k}" class="text-caption text-neutral-500">{FIELD_LABEL[k]}</label><Alt {k} /></div>
												<input id="c-{k}" class={input} value={qa.f[k].value} oninput={(e) => qa.type(k, e.currentTarget.value)} />
												<Alt {k} chip={false} />
											</div>
										{/each}
									</div>
								{/if}
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		</section>

		<!-- Live card preview (wide only) -->
		<aside class="hidden lg:block">
			<div class="sticky top-6 rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
				<div class="mb-2 text-xxs uppercase tracking-widest text-neutral-500">Will be saved as</div>
				{#if qa.photos.length}<Photo hue={qa.photos[0].hue} cls="aspect-video w-full" />{:else}<div class="flex aspect-video items-center justify-center rounded-xl bg-neutral-800 text-caption text-neutral-600">no photo</div>{/if}
				<div class="mt-3 text-h4 text-neutral-100">{qa.f.name.value || '—'}</div>
				<div class="text-body-sm text-neutral-400">{qa.f.location.value || 'no location'}</div>
				<div class="mt-1 font-mono text-body-sm text-neutral-300">{qa.f.assetId.value || '999-… (automatic)'}</div>
				{#if qa.f.description.value}<p class="mt-2 text-caption text-neutral-400">{qa.f.description.value}</p>{/if}
			</div>
		</aside>
	</div>

	<div class="glass fixed inset-x-0 bottom-16 z-30 border-t border-neutral-800 px-4 py-3 lg:sticky lg:bottom-0 lg:mt-6 lg:rounded-2xl lg:border">
		<div class="mx-auto flex max-w-5xl items-center gap-3">
			<span class="flex-1 text-caption">
				{#if !qa.canSave}<span class="text-error-400">Still needed: {[!qa.f.name.value && 'name', !qa.f.location.value && 'location'].filter(Boolean).join(', ')}</span>
				{:else if hintsPreview.length}<span class="text-warning-400">Can save · will flag {hintsPreview.join(', ')}</span>
				{:else}<span class="text-success-500">All set</span>{/if}
			</span>
			<button class="rounded-xl bg-primary-600 px-8 py-3 font-medium text-white disabled:opacity-40" disabled={!qa.canSave} onclick={() => qa.save()}>Save</button>
		</div>
	</div>
{/if}
