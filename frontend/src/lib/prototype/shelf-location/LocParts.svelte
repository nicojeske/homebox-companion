<script lang="ts">
	/**
	 * PROTOTYPE: shared overlays of the location page: item detail (desktop right pane / phone
	 * stand-in), the select count bar, and the Rename / Move / Delete sheets.
	 */
	import { X, Pencil, FolderInput, Trash2, ArrowRightLeft, Handshake, Archive, Printer, MoreHorizontal, Tag } from 'lucide-svelte';
	import { ps, fmtAid, isTagged } from './state.svelte';
	import Thumb from './Thumb.svelte';
	import LocPicker from './LocPicker.svelte';

	let { part }: { part: 'detail' | 'selectbar' | 'sheets' } = $props();
	const d = $derived(ps.item(ps.detail));
	const here = $derived(ps.loc(ps.locId));
	let name = $state('');
	$effect(() => {
		if (ps.sheet === 'rename' || ps.sheet === 'settings') name = here?.name ?? '';
	});
	const nItems = $derived(ps.items.filter((i) => i.loc === ps.locId).length);
	const nSubs = $derived(ps.children(ps.locId).length);
</script>

{#if part === 'detail'}
	{#if d}
		<div class="rounded-xl border border-neutral-800 bg-neutral-900 p-4">
			<div class="mb-3 flex items-start gap-2">
				<h3 class="flex-1 text-h4 text-neutral-100">{d.name}</h3>
				<button class="text-neutral-500" aria-label="Close" onclick={() => (ps.detail = null)}><X size={18} /></button>
			</div>
			<Thumb hue={d.hue} size={400} none={!d.photos} cls="!w-full !h-auto aspect-[4/3] mb-3" />
			<div class="mb-3 flex flex-wrap gap-1.5 text-caption">
				{#each [['Move', ArrowRightLeft], ['Lend', Handshake], ['Gone', Archive]] as [l, I] (l)}
					{@const Icon = I as typeof Archive}
					<span class="flex items-center gap-1 rounded-full border border-neutral-700 px-2.5 py-1 text-neutral-200"><Icon size={13} /> {l}</span>
				{/each}
			</div>
			<dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body-sm">
				<dt class="text-neutral-500">Location</dt><dd class="text-neutral-200">{ps.path(d.loc)}</dd>
				<dt class="text-neutral-500">Asset ID</dt><dd class="font-mono text-neutral-200">{isTagged(d.aid) ? fmtAid(d.aid) : 'automatic, not tagged'}</dd>
				<dt class="text-neutral-500">Tags</dt><dd class="text-neutral-200">{d.tags.join(', ') || '—'}</dd>
			</dl>
			<p class="mt-3 text-caption text-neutral-600">(the decided Fix-it item page renders here)</p>
		</div>
	{:else}
		<div class="flex h-64 items-center justify-center rounded-xl border border-dashed border-neutral-800 text-body-sm text-neutral-600">Pick an item</div>
	{/if}
{:else if part === 'selectbar'}
	{#if ps.selecting}
		<div class="fixed inset-x-0 bottom-16 z-40 border-t border-primary-500/40 bg-neutral-900 p-2 lg:bottom-0 lg:pl-64">
			<div class="mx-auto flex max-w-3xl items-center gap-1.5 text-body-sm">
				<button class="p-2 text-neutral-400" aria-label="Clear" onclick={() => ps.clearSel()}><X size={18} /></button>
				<span class="flex-1 text-neutral-200">{ps.sel.size} selected</span>
				<button class="flex items-center gap-1 rounded-lg bg-neutral-800 px-3 py-2 text-neutral-100" onclick={() => ps.bulk('Move')}><ArrowRightLeft size={15} /> Move</button>
				<button class="flex items-center gap-1 rounded-lg bg-neutral-800 px-3 py-2 text-neutral-100" onclick={() => ps.bulk('Print tags')}><Printer size={15} /> Print</button>
				<button class="flex items-center gap-1 rounded-lg bg-neutral-800 px-3 py-2 text-neutral-100" onclick={() => ps.bulk('Add tag')}><Tag size={15} /></button>
				<button class="rounded-lg bg-neutral-800 px-3 py-2 text-neutral-100" aria-label="More bulk actions" onclick={() => ps.bulk('Lend / Gone / Delete')}><MoreHorizontal size={15} /></button>
			</div>
		</div>
	{/if}
{:else if here}
	{#if ps.sheet === 'menu'}
		<div class="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 lg:items-center" role="presentation" onclick={(e) => e.target === e.currentTarget && (ps.sheet = null)}>
			<div class="w-full max-w-sm rounded-t-2xl border border-neutral-800 bg-neutral-900 p-2 lg:rounded-2xl">
				<button class="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-neutral-100 hover:bg-neutral-800" onclick={() => (ps.sheet = 'rename')}><Pencil size={18} /> Rename</button>
				<button class="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-neutral-100 hover:bg-neutral-800" onclick={() => (ps.sheet = 'move')}><FolderInput size={18} /> Move to another location…</button>
				<button class="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left hover:bg-neutral-800 {ps.isEmpty(here.id) ? 'text-error-400' : 'text-neutral-500'}" onclick={() => (ps.sheet = 'delete')}>
					<Trash2 size={18} /> <span class="flex-1">Delete</span>{#if !ps.isEmpty(here.id)}<span class="text-caption">only when empty</span>{/if}
				</button>
			</div>
		</div>
	{:else if ps.sheet === 'rename'}
		<div class="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 lg:items-center" role="presentation" onclick={(e) => e.target === e.currentTarget && (ps.sheet = null)}>
			<div class="w-full max-w-sm rounded-t-2xl border border-neutral-800 bg-neutral-900 p-4 lg:rounded-2xl">
				<h2 class="mb-3 text-h4 text-neutral-100">Rename {here.name}</h2>
				<input class="mb-3 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-100" bind:value={name} />
				<button class="w-full rounded-lg bg-primary-600 py-2.5 text-white" onclick={() => { ps.renameLoc(here.id, name); ps.sheet = null; }}>Save</button>
			</div>
		</div>
	{:else if ps.sheet === 'delete'}
		<div class="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 lg:items-center" role="presentation" onclick={(e) => e.target === e.currentTarget && (ps.sheet = null)}>
			<div class="w-full max-w-sm rounded-t-2xl border border-neutral-800 bg-neutral-900 p-4 lg:rounded-2xl">
				{#if ps.isEmpty(here.id)}
					<h2 class="mb-2 text-h4 text-neutral-100">Delete {here.name}?</h2>
					<p class="mb-4 text-body-sm text-neutral-400">It's empty. You'll land on {ps.loc(here.parent)?.name ?? 'Locations'}.</p>
					<button class="w-full rounded-lg bg-error-600 py-2.5 text-white" onclick={() => ps.deleteLoc(here.id)}>Delete</button>
				{:else}
					<h2 class="mb-2 text-h4 text-neutral-100">{here.name} isn't empty</h2>
					<p class="mb-4 text-body-sm text-neutral-400">It still holds {nItems} item{nItems === 1 ? '' : 's'}{nSubs ? ` and ${nSubs} sub-location${nSubs === 1 ? '' : 's'}` : ''}{ps.items.some((i) => i.loc === here.id && i.state === 'gone') ? ' (gone items count too)' : ''}. Move them out first, or merge this location in Cleanup.</p>
					<button class="w-full rounded-lg bg-neutral-800 py-2.5 text-neutral-100" onclick={() => (ps.sheet = null)}>OK</button>
				{/if}
			</div>
		</div>
	{:else if ps.sheet === 'settings'}
		<div class="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 lg:items-center" role="presentation" onclick={(e) => e.target === e.currentTarget && (ps.sheet = null)}>
			<div class="w-full max-w-md rounded-t-2xl border border-neutral-800 bg-neutral-900 p-4 lg:rounded-2xl">
				<h2 class="mb-3 text-h4 text-neutral-100">Location settings</h2>
				<label class="mb-3 block"><span class="text-caption text-neutral-400">Name</span><input class="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-100" bind:value={name} onblur={() => ps.renameLoc(here.id, name)} /></label>
				<div class="mb-3"><span class="text-caption text-neutral-400">Inside</span><button class="mt-1 flex w-full items-center justify-between rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-left text-body-sm text-neutral-200" onclick={() => (ps.sheet = 'move')}>{here.parent ? ps.path(here.parent) : 'Top level'} <FolderInput size={16} /></button></div>
				<label class="mb-4 flex items-center justify-between text-body-sm text-neutral-300">Catch-all location <span class="text-caption text-neutral-500">(Cleanup flags items here)</span><input type="checkbox" checked={!!here.catchAll} onchange={(e) => (here.catchAll = e.currentTarget.checked)} /></label>
				<button class="w-full rounded-lg border py-2.5 text-body-sm {ps.isEmpty(here.id) ? 'border-error-500/50 text-error-400' : 'border-neutral-800 text-neutral-600'}" disabled={!ps.isEmpty(here.id)} onclick={() => ps.deleteLoc(here.id)}>
					{ps.isEmpty(here.id) ? 'Delete this location' : `Delete: only when empty (${nItems} items, ${nSubs} sub-locations)`}
				</button>
			</div>
		</div>
	{/if}
	<LocPicker open={ps.sheet === 'move'} title="Move {here.name} into…" allowTop exclude={[here.id, ...ps.descendants(here.id)]} onclose={() => (ps.sheet = null)} onpick={(id) => { ps.moveLoc(here.id, id); ps.sheet = null; }} />
{/if}
