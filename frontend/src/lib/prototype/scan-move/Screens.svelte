<script lang="ts">
	/**
	 * PROTOTYPE: the screens a scan opens. `s` is the screen; `inSheet` renders it compact for
	 * variant B's bottom sheet. Variant C routes spare tags and barcodes into Search with a
	 * "Scanned" card on top (see the search branch below).
	 */
	import { Tag, PackagePlus, Search as SearchIcon, MapPin, Handshake, Archive, ArrowRightLeft, ScanBarcode, CircleHelp, Plus } from 'lucide-svelte';
	import { ps, KIND_LABEL, type Screen, type Item } from './state.svelte';

	let { s, inSheet = false }: { s: Screen; inSheet?: boolean } = $props();
	let q = $state('');
	const list = $derived(
		[...ps.items]
			.filter((i) => !q || i.name.toLowerCase().includes(q.toLowerCase()))
			.sort((a, b) => Number(!!a.tag) - Number(!!b.tag)),
	);
	const barcodeMatches = $derived(s.kind === 'barcode' || s.kind === 'search' ? ps.items.filter((i) => i.barcode === (s.kind === 'barcode' ? s.raw : s.scanned?.raw)) : []);
</script>

{#snippet itemRow(it: Item, onclick: () => void, mark = false)}
	<button class="flex w-full items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900 p-2.5 text-left" {onclick}>
		<span class="h-10 w-10 shrink-0 rounded-lg bg-gradient-to-br from-neutral-600 to-neutral-800"></span>
		<span class="min-w-0 flex-1">
			<span class="block truncate text-body-sm text-neutral-100">{it.name}</span>
			<span class="block truncate text-caption text-neutral-500">{it.path}</span>
		</span>
		{#if it.state === 'lent'}<span class="rounded-full bg-warning-500/15 px-2 text-xxs text-warning-400">Lent · {it.lentTo}</span>{/if}
		{#if it.state === 'gone'}<span class="rounded-full bg-neutral-700 px-2 text-xxs text-neutral-300">Gone</span>{/if}
		{#if it.tag}<span class="font-mono text-caption text-neutral-400">{it.tag}</span>{:else if mark}<span class="rounded-full bg-primary-500/15 px-2 text-xxs text-primary-300">not tagged</span>{/if}
	</button>
{/snippet}

{#snippet spareChoice(tag: string)}
	<div class="rounded-2xl border border-primary-500/30 bg-primary-500/5 p-4">
		<div class="flex items-center gap-2 text-caption text-primary-300"><Tag size={14} /> Spare asset tag · on nothing yet</div>
		<div class="my-2 font-mono text-h3 text-neutral-100">{tag}</div>
		<div class="grid gap-2 {inSheet ? 'grid-cols-2' : ''}">
			<button class="flex min-h-touch items-center justify-center gap-2 rounded-xl bg-primary-600 px-3 text-body-sm font-medium text-white" onclick={() => ps.open({ kind: 'add', preset: `asset tag ${tag}` })}><PackagePlus size={18} /> New item with this tag</button>
			<button class="flex min-h-touch items-center justify-center gap-2 rounded-xl border border-neutral-600 px-3 text-body-sm text-neutral-100" onclick={() => ps.open({ kind: 'tagExisting', tag })}><Tag size={18} /> Tag an existing item</button>
		</div>
	</div>
{/snippet}

{#snippet barcodeResult(raw: string, outcome: string)}
	{@const lookupName = outcome === 'none' ? 'Anker USB-C hub 7-in-1' : null}
	<div class="mb-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-3">
		<div class="flex items-center gap-2 text-caption text-neutral-400"><ScanBarcode size={14} /> Product barcode <span class="font-mono text-neutral-300">{raw}</span></div>
		{#if outcome === 'many'}
			<p class="mt-1 text-body-sm text-neutral-200">{barcodeMatches.length} items carry this barcode.</p>
		{:else if outcome === 'none'}
			<p class="mt-1 text-body-sm text-neutral-200">Not on any item. Lookup found <b>{lookupName}</b>.</p>
		{:else}
			<p class="mt-1 text-body-sm text-neutral-200">Not on any item, and the lookup found nothing.</p>
		{/if}
		{#if outcome !== 'many'}
			<button class="mt-2 flex min-h-touch w-full items-center justify-center gap-2 rounded-xl bg-primary-600 text-body-sm font-medium text-white" onclick={() => ps.open({ kind: 'add', preset: `barcode ${raw}${lookupName ? ', name ' + lookupName : ''}` })}><Plus size={18} /> Add as new item</button>
		{/if}
	</div>
	{#if outcome === 'many'}
		<div class="space-y-2">{#each barcodeMatches as it (it.id)}{@render itemRow(it, () => ps.open({ kind: 'item', item: it }))}{/each}</div>
	{:else if outcome === 'none'}
		<div class="mb-1 text-caption text-neutral-500">Similar names in your inventory</div>
		<div class="space-y-2">{#each ps.items.filter((i) => i.name.includes('USB')) as it (it.id)}{@render itemRow(it, () => ps.open({ kind: 'item', item: it }))}{/each}</div>
	{/if}
{/snippet}

{#if s.kind === 'home'}
	<div class="space-y-3">
		<button class="flex w-full items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-900 px-3 py-3 text-neutral-500" onclick={() => ps.open({ kind: 'search', q: '' })}><SearchIcon size={18} /> Search everything</button>
		<div class="grid grid-cols-2 gap-2">
			<button class="flex min-h-touch items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-900 p-3 text-body-sm text-neutral-200" onclick={() => ps.startMove()}><ArrowRightLeft size={18} /> Move things</button>
			<button class="flex min-h-touch items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-900 p-3 text-body-sm text-neutral-200" onclick={() => ps.open({ kind: 'add', preset: '' })}><PackagePlus size={18} /> Add item</button>
		</div>
		<p class="pt-4 text-caption text-neutral-500">Stub home. Use <b class="text-fuchsia-300">Simulate</b> to fake a scan from here, from the BLE scanner or the camera (Scan button).</p>
		<div class="text-caption text-neutral-600">Recently added</div>
		{#each ps.items.slice(0, 4) as it (it.id)}{@render itemRow(it, () => ps.open({ kind: 'item', item: it }))}{/each}
	</div>
{:else if s.kind === 'item'}
	{@const it = ps.items.find((i) => i.id === s.item.id) ?? s.item}
	<div class="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
		<div class="mb-3 h-32 rounded-xl bg-gradient-to-br from-neutral-600 to-neutral-800"></div>
		<div class="text-h3 text-neutral-100">{it.name}</div>
		<div class="mt-1 flex items-center gap-1 text-caption text-neutral-400"><MapPin size={13} /> {it.path}</div>
		{#if it.state === 'lent'}
			<div class="mt-3 rounded-xl border border-warning-500/40 bg-warning-500/10 p-3 text-body-sm text-warning-300">With {it.lentTo} since {it.since} <button class="mt-2 block w-full rounded-lg bg-warning-500 py-2 font-medium text-black">Returned</button></div>
		{:else if it.state === 'gone'}
			<div class="mt-3 rounded-xl border border-neutral-600 bg-neutral-800 p-3 text-body-sm text-neutral-300">{it.goneReason} <button class="mt-2 block w-full rounded-lg bg-neutral-200 py-2 font-medium text-black">Not gone after all</button></div>
		{/if}
		<div class="mt-3 flex gap-2 text-caption">
			<span class="rounded-full border border-neutral-700 px-3 py-1 text-neutral-300">Move</span>
			<span class="flex items-center gap-1 rounded-full border border-neutral-700 px-3 py-1 text-neutral-300"><Handshake size={12} /> Lend…</span>
			<span class="flex items-center gap-1 rounded-full border border-neutral-700 px-3 py-1 text-neutral-300"><Archive size={12} /> Gone…</span>
		</div>
		<div class="mt-3 font-mono text-caption text-neutral-500">{it.tag ?? 'not tagged'}</div>
	</div>
	<p class="mt-3 text-caption text-neutral-600">Stub of the decided "Fix-it" item page.</p>
{:else if s.kind === 'location'}
	<div class="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
		<div class="flex items-center gap-1 text-h4 text-neutral-100"><MapPin size={18} /> {s.loc.path}</div>
		<div class="mt-3 space-y-2">{#each ps.items.filter((i) => i.path === s.loc.path && i.state !== 'gone') as it (it.id)}{@render itemRow(it, () => ps.open({ kind: 'item', item: it }))}{/each}</div>
	</div>
	<p class="mt-3 text-caption text-neutral-600">Stub location page (shaped in another ticket).</p>
{:else if s.kind === 'spare'}
	{@render spareChoice(s.tag)}
{:else if s.kind === 'tagExisting'}
	<div class="mb-3 flex items-center gap-2 rounded-xl bg-primary-500/10 px-3 py-2 text-body-sm text-primary-200"><Tag size={16} /> Put <b class="font-mono">{s.tag}</b> on…</div>
	<input class="mb-3 w-full rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2.5 text-neutral-100" placeholder="Search all items" bind:value={q} />
	<div class="mb-1 text-caption text-neutral-500">Not tagged first</div>
	<div class="space-y-2">{#each list as it (it.id)}{@render itemRow(it, () => ps.tagItem(it, s.tag), true)}{/each}</div>
	{#if ps.confirmReplace}
		<div class="fixed inset-0 z-[70] flex items-end bg-black/50 sm:items-center sm:justify-center">
			<div class="mx-auto w-full max-w-md rounded-t-3xl bg-neutral-900 p-4 sm:rounded-3xl">
				<p class="text-body text-neutral-100">{ps.confirmReplace.item.name} already has <b class="font-mono">{ps.confirmReplace.item.tag}</b>.</p>
				<p class="mt-1 text-body-sm text-neutral-400">Replace it with <b class="font-mono">{ps.confirmReplace.tag}</b>? The old tag becomes spare.</p>
				<div class="mt-4 grid grid-cols-2 gap-2">
					<button class="min-h-touch rounded-xl border border-neutral-600 text-neutral-200" onclick={() => (ps.confirmReplace = null)}>Cancel</button>
					<button class="min-h-touch rounded-xl bg-primary-600 text-white" onclick={() => ps.tagItem(ps.confirmReplace!.item, ps.confirmReplace!.tag)}>Replace</button>
				</div>
			</div>
		</div>
	{/if}
{:else if s.kind === 'barcode'}
	{@render barcodeResult(s.raw, s.outcome)}
{:else if s.kind === 'search'}
	<input class="mb-3 w-full rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2.5 text-neutral-100" placeholder="Search everything" value={s.q} />
	{#if s.scanned}
		{@const c = s.scanned}
		<div class="mb-2 flex items-center gap-2 text-caption text-neutral-400"><CircleHelp size={14} /> Scanned a {KIND_LABEL[c.kind]}: <span class="truncate font-mono text-neutral-200">{c.raw}</span></div>
		{#if c.kind === 'spare'}{@render spareChoice(c.tag)}
		{:else if c.kind === 'barcode'}{@render barcodeResult(c.raw, c.outcome)}
		{:else}<p class="text-body-sm text-neutral-400">No matches for this text.</p>{/if}
	{:else}
		<div class="space-y-2">{#each ps.items.filter((i) => !s.q || i.name.toLowerCase().includes(s.q.toLowerCase())) as it (it.id)}{@render itemRow(it, () => ps.open({ kind: 'item', item: it }))}{/each}</div>
	{/if}
{:else if s.kind === 'add'}
	<div class="rounded-2xl border border-neutral-800 bg-neutral-900 p-4 text-body-sm text-neutral-300">
		<div class="mb-2 text-caption text-warning-400">Listening: a spare tag, location code or product barcode fills this form</div>
		Stub of the decided quick-add form{#if s.preset}, preset with <b>{s.preset}</b>{/if}. It is a task: scans it understands fill it, an item tag shows "Open" and stays here.
	</div>
{/if}
