<script lang="ts">
	/**
	 * PROTOTYPE quick-add variant A, "One form" (won round 1; round 2 moves Description and Tags out
	 * of More and gives Tags a picker): a plain scrolling form. Photos on top (left column
	 * when wide), the four main fields, a More fold with a summary line, a sticky Save bar.
	 * Sources show as small chips; disagreeing values as a dashed "AI: … · use" pill under the field.
	 * After saving: a full confirmation card with Open item / Add another.
	 */
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { Camera, ImagePlus, Printer, ScanLine, MapPin, ChevronDown, Check, Loader2, Minus, Plus, Barcode, Radio, X, RotateCcw } from 'lucide-svelte';
	import { qa, MORE_FIELDS, FIELD_LABEL } from './state.svelte';
	import Alt from './Alt.svelte';
	import TagPicker from './TagPicker.svelte';
	import Photo from './Photo.svelte';
	const input = 'w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2.5 text-neutral-100 placeholder:text-neutral-500';
</script>

<svelte:window onpaste={() => !qa.touch && qa.addPhoto('pasted')} />

{#if qa.saved}
	<div class="mx-auto max-w-md rounded-3xl border border-success-500/30 bg-success-500/5 p-6 text-center">
		<div class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-success-500/20 text-success-500"><Check size={26} /></div>
		<div class="text-h3 text-neutral-100">{qa.saved.name}</div>
		<div class="mt-1 text-body-sm text-neutral-400">{qa.saved.location} · <span class="font-mono">{qa.saved.assetId}</span></div>
		{#if qa.saved.hints.length}
			<div class="mt-4 flex flex-wrap justify-center gap-1.5">
				{#each qa.saved.hints as h (h)}<span class="rounded-full bg-warning-500/15 px-2.5 py-0.5 text-caption text-warning-400">{h}</span>{/each}
			</div>
			<p class="mt-1 text-caption text-neutral-500">Fix later in Cleanup, or now from the item page.</p>
		{/if}
		<div class="mt-6 flex gap-2">
			<a href="/prototype-qa/item?variant={qa.variant}" class="flex-1 rounded-xl bg-neutral-800 py-3 text-neutral-100">Open item</a>
			<button class="flex-1 rounded-xl bg-primary-600 py-3 font-medium text-white" onclick={() => qa.addAnother()}>Add another</button>
		</div>
		<p class="mt-2 text-caption text-neutral-500">Add another keeps {qa.saved.location}{qa.touch ? ' and keeps listening for scans' : ''}.</p>
	</div>
{:else}
	{#if qa.draftBanner}
		<div class="mb-4 flex items-center gap-3 rounded-xl border border-primary-500/30 bg-primary-500/10 px-4 py-2.5 text-body-sm text-primary-200">
			<RotateCcw size={16} /><span class="flex-1">Your draft from earlier is back.</span>
			<button class="font-medium text-primary-300" onclick={() => qa.reset(true)}>Discard</button>
		</div>
	{/if}
	{#if qa.presetAsk}
		<div class="mb-4 rounded-xl border border-warning-500/30 bg-warning-500/10 p-4 text-body-sm text-neutral-200">
			You scanned tag <b class="font-mono">001-298</b>, but a draft is open ("{qa.f.name.value}").
			<div class="mt-3 flex gap-2">
				<button class="flex-1 rounded-lg bg-neutral-800 py-2" onclick={() => { qa.replace('assetId', '001-298', 'scan'); qa.presetAsk = null; }}>Add to current draft</button>
				<button class="flex-1 rounded-lg bg-primary-600 py-2 text-white" onclick={() => qa.setPreset('tag', false)}>Start new</button>
			</div>
		</div>
	{/if}
	{#if qa.touch}
		<div class="mb-3 flex items-center gap-2 text-caption text-success-500"><Radio size={14} class="animate-pulse" /> Listening: a spare tag, location tag or product barcode fills this form</div>
	{/if}

	<div class="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
		<!-- Photos -->
		<section>
			{#if qa.photos.length}
				<div class="hidden lg:block"><Photo hue={qa.photos[0].hue} label="primary" cls="aspect-square w-full" /></div>
			{/if}
			<div class="flex gap-2 overflow-x-auto pb-1 lg:mt-2 lg:flex-wrap">
				{#each qa.photos as p, i (p.id)}
					<div class="relative {i === 0 ? 'lg:hidden' : ''}">
						<Photo hue={p.hue} label={i === 0 ? 'primary' : p.label} />
						<button class="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white" onclick={() => qa.removePhoto(p.id)} aria-label="Remove"><X size={12} /></button>
					</div>
				{/each}
				{#if qa.touch}
					<button class="flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-neutral-700 text-caption text-neutral-400" onclick={() => qa.addPhoto()}><Camera size={22} />Photo</button>
				{/if}
			</div>
			{#if !qa.touch}
				<button class="mt-2 flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed border-neutral-700 py-6 text-body-sm text-neutral-400 hover:border-primary-500" onclick={() => qa.addPhoto('file')}>
					<ImagePlus size={24} /> Drop photos, paste (Ctrl+V) or choose files
				</button>
			{/if}
			<div class="mt-2 text-caption">
				{#if qa.ai === 'running'}<span class="flex items-center gap-1.5 text-fuchsia-300"><Loader2 size={14} class="animate-spin" /> AI is looking at the photo…</span>
				{:else if qa.ai === 'done'}<span class="text-fuchsia-300/80">AI filled empty fields. Another photo (e.g. the serial plate) refines it.</span>
				{:else if qa.ai === 'unavailable'}<span class="text-warning-400">AI unavailable. Photos are still attached.</span>
				{:else}<span class="text-neutral-500">The AI starts as soon as you add a photo.</span>{/if}
			</div>
			{#if qa.lookup !== 'idle'}
				<div class="mt-3 flex items-center gap-3 rounded-xl border border-sky-500/30 bg-sky-500/5 p-3">
					{#if qa.lookup === 'running'}<Loader2 size={18} class="animate-spin text-sky-300" /><span class="text-body-sm text-sky-200">Looking up {qa.f.barcode.value}…</span>
					{:else if qa.lookup === 'found' && qa.preview}
						<div class="h-12 w-12 shrink-0 rounded-lg bg-white/90"></div>
						<div class="min-w-0 text-body-sm"><div class="truncate text-sky-100">{qa.preview.title}</div><div class="text-caption text-neutral-500">Lookup · stock image, not attached</div></div>
					{:else}<Barcode size={18} class="text-neutral-400" /><span class="text-body-sm text-neutral-300">{qa.lookup === 'none' ? 'Barcode not found' : 'Lookup limit reached for today'}. Barcode kept; type the rest.</span>{/if}
				</div>
			{/if}
			{#if qa.goneInfo}<p class="mt-2 rounded-lg bg-neutral-800 px-3 py-2 text-caption text-neutral-300">{qa.goneInfo}</p>{/if}
		</section>

		<!-- Fields -->
		<section class="flex flex-col gap-4">
			<div>
				<div class="mb-1 flex items-center justify-between"><label for="a-name" class="text-caption text-neutral-400">Name</label><Alt k="name" /></div>
				<input id="a-name" class="{input} text-body-lg" value={qa.f.name.value} oninput={(e) => qa.type('name', e.currentTarget.value)} placeholder="What is it?" />
				<Alt k="name" chip={false} />
			</div>
			<div>
				<div class="mb-1 flex items-center justify-between"><span class="text-caption text-neutral-400">Location</span><Alt k="location" /></div>
				<button class="{input} flex items-center gap-2 text-left" onclick={() => qa.scanLocation()}>
					<MapPin size={16} class="text-neutral-500" />
					<span class="flex-1 {qa.f.location.value ? '' : 'text-neutral-500'}">{qa.f.location.value || 'Pick a location'}</span>
					{#if qa.touch}<ScanLine size={16} class="text-neutral-500" />{/if}
				</button>
			</div>
			<div>
				<div class="mb-1 flex items-center justify-between"><span class="text-caption text-neutral-400">Asset tag</span><Alt k="assetId" /></div>
				<div class="flex gap-2">
					{#if qa.touch}
						<div class="{input} flex flex-1 items-center gap-2">
							{#if qa.f.assetId.value}<span class="font-mono text-body-lg">{qa.f.assetId.value}</span>
							{:else}<ScanLine size={16} class="text-neutral-500" /><span class="text-neutral-500">Scan a spare tag</span>{/if}
						</div>
					{:else}
						<input class="{input} flex-1 font-mono" placeholder="Type a spare tag's number" value={qa.f.assetId.value} onchange={(e) => qa.typeAssetId(e.currentTarget.value)} />
					{/if}
					<button class="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 text-body-sm text-neutral-200 disabled:opacity-50" disabled={qa.printing} onclick={() => qa.printTag()}>
						{#if qa.printing}<Loader2 size={16} class="animate-spin" />{:else}<Printer size={16} />{/if} Print tag
					</button>
				</div>
				{#if qa.lastPrint && !qa.printing}<button class="mt-1 text-caption text-neutral-500 underline" onclick={() => qa.reprintLast()}>Reprint last ({qa.lastPrint})</button>{/if}
			</div>
			<div>
				<span class="mb-1 block text-caption text-neutral-400">Quantity</span>
				<div class="flex w-36 items-center rounded-lg border border-neutral-700 bg-neutral-800">
					<button class="p-2.5 text-neutral-400" onclick={() => qa.type('quantity', String(Math.max(1, +(qa.f.quantity.value || 1) - 1)))}><Minus size={16} /></button>
					<span class="flex-1 text-center text-neutral-100">{qa.f.quantity.value || 1}</span>
					<button class="p-2.5 text-neutral-400" onclick={() => qa.type('quantity', String(+(qa.f.quantity.value || 1) + 1))}><Plus size={16} /></button>
				</div>
			</div>

			<div>
				<div class="mb-1 flex items-center justify-between"><span class="text-caption text-neutral-400">Tags</span><Alt k="tags" /></div>
				<TagPicker tags={qa.tagList} aiSource={qa.f.tags.source === 'ai'} suggestions={qa.tagSuggest} onchange={(t) => qa.setTags(t)} />
			</div>
			<div>
				<div class="mb-1 flex items-center justify-between"><label for="a-desc" class="text-caption text-neutral-400">Description</label><Alt k="description" /></div>
				<textarea id="a-desc" rows="2" class={input} value={qa.f.description.value} oninput={(e) => qa.type('description', e.currentTarget.value)} placeholder="Anything worth knowing (the AI fills this from photos)"></textarea>
				<Alt k="description" chip={false} />
			</div>

			<div class="rounded-xl border border-neutral-800">
				<button class="flex w-full items-center gap-2 px-4 py-3 text-left" onclick={() => (qa.moreOpen = !qa.moreOpen)}>
					<span class="font-medium text-neutral-200">More</span>
					<span class="flex-1 truncate text-caption text-neutral-500">
						{qa.filledMore.length ? qa.filledMore.map((k) => FIELD_LABEL[k]).join(' · ') : 'Maker, model, serial, price, barcode…'}
					</span>
					<ChevronDown size={18} class="text-neutral-500 transition {qa.moreOpen ? 'rotate-180' : ''}" />
				</button>
				{#if qa.moreOpen}
					<div class="grid gap-3 border-t border-neutral-800 p-4 lg:grid-cols-2">
						{#each MORE_FIELDS as k (k)}
							<div class={k === 'notes' ? 'lg:col-span-2' : ''}>
								<div class="mb-1 flex items-center justify-between"><label for="a-{k}" class="text-caption text-neutral-400">{FIELD_LABEL[k]}</label><Alt {k} /></div>
								{#if k === 'notes'}
									<textarea id="a-{k}" rows="2" class={input} value={qa.f[k].value} oninput={(e) => qa.type(k, e.currentTarget.value)}></textarea>
								{:else}
									<input id="a-{k}" class="{input} {k === 'barcode' || k === 'serial' ? 'font-mono' : ''}" value={qa.f[k].value} oninput={(e) => qa.type(k, e.currentTarget.value)} />
								{/if}
								<Alt {k} chip={false} />
							</div>
						{/each}
					</div>
				{/if}
			</div>

			{#if qa.errors.length}<p class="text-body-sm text-error-400">{qa.errors.join(' ')}</p>{/if}
		</section>
	</div>

	<div class="glass fixed inset-x-0 bottom-16 z-30 border-t border-neutral-800 px-4 py-3 lg:sticky lg:bottom-0 lg:mt-6 lg:rounded-2xl lg:border">
		<div class="mx-auto flex max-w-5xl items-center gap-3">
			<span class="flex-1 text-caption text-neutral-500">{qa.editMode ? 'Editing' : 'Draft saved on this device'}</span>
			{#if qa.editMode}<a href="/prototype-qa/item?variant={qa.variant}" class="rounded-xl px-4 py-3 text-neutral-300">Cancel</a>{/if}
			<button class="rounded-xl bg-primary-600 px-8 py-3 font-medium text-white disabled:opacity-40" disabled={!qa.canSave} onclick={() => qa.save()}>Save</button>
		</div>
	</div>
{/if}
