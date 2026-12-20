<script lang="ts">
	/**
	 * PROTOTYPE location page B, "Grouped by sub-location": everything inside shows by default,
	 * grouped under each sub-location's header (collapsible; the header opens that location). An
	 * Edit button turns the title into a rename field and shows Move and Delete inline. Actions sit in
	 * a sticky bar. Desktop: location tree | grouped list | detail.
	 */
	import { Plus, Layers, ArrowRightLeft, ChevronRight, ChevronDown, Pencil, FolderInput, Trash2, Check, Eye, EyeOff, Inbox } from 'lucide-svelte';
	import { ps } from './state.svelte';
	import ItemRow from './ItemRow.svelte';
	import LocParts from './LocParts.svelte';

	const here = $derived(ps.loc(ps.locId)!);
	const groups = $derived([ps.locId, ...ps.descendants(ps.locId)].map((id) => ({ id, items: ps.itemsIn(id, false) })).filter((g) => g.id === ps.locId || g.items.length || ps.isEmpty(g.id)));
	const total = $derived(ps.itemsIn(ps.locId, true, false).length);
	const gone = $derived(ps.goneCount(ps.locId, true));
	let name = $state('');
	function toggle(id: string) {
		const s = new Set(ps.collapsed);
		if (s.has(id)) s.delete(id);
		else s.add(id);
		ps.collapsed = s;
	}
	function rel(id: string) {
		return ps.chain(id).slice(ps.chain(ps.locId).length).map((l) => l.name).join(' › ');
	}
	const roots = $derived(ps.locs.filter((l) => !l.parent));
</script>

{#snippet tree(id: string, depth: number)}
	{@const l = ps.loc(id)!}
	<button class="flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left text-body-sm {id === ps.locId ? 'bg-primary-500/15 text-primary-200' : 'text-neutral-300 hover:bg-neutral-800'}" style="padding-left:{0.5 + depth * 0.9}rem" onclick={() => ps.openLoc(id)}>
		<span class="flex-1 truncate">{l.name}</span><span class="text-xxs text-neutral-500">{ps.itemsIn(id, true, false).length}</span>
	</button>
	{#if ps.chain(ps.locId).some((c) => c.id === id) || depth === 0}
		{#each ps.children(id) as c (c.id)}{@render tree(c.id, depth + 1)}{/each}
	{/if}
{/snippet}

{#if here}
	<div class="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)_20rem] lg:gap-5">
		<aside class="hidden lg:block">
			<div class="sticky top-5 rounded-xl border border-neutral-800 p-2">
				<div class="mb-1 px-2 text-xxs font-semibold uppercase tracking-widest text-neutral-500">Locations</div>
				{#each roots as r (r.id)}{@render tree(r.id, 0)}{/each}
			</div>
		</aside>
		<div>
			<nav class="mb-1 flex flex-wrap items-center gap-1 text-caption text-neutral-500">
				{#each ps.chain(ps.locId).slice(0, -1) as l, i (l.id)}{#if i}<ChevronRight size={12} />{/if}<button class="hover:text-neutral-200" onclick={() => ps.openLoc(l.id)}>{l.name}</button>{/each}
			</nav>
			{#if ps.editing}
				<div class="mb-3 rounded-xl border border-primary-500/40 bg-neutral-900 p-3">
					<input class="mb-2 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-h4 text-neutral-100" bind:value={name} />
					<div class="flex flex-wrap gap-2 text-body-sm">
						<button class="flex items-center gap-1 rounded-lg bg-primary-600 px-3 py-1.5 text-white" onclick={() => { ps.renameLoc(here.id, name); ps.editing = false; }}><Check size={15} /> Done</button>
						<button class="flex items-center gap-1 rounded-lg bg-neutral-800 px-3 py-1.5 text-neutral-100" onclick={() => (ps.sheet = 'move')}><FolderInput size={15} /> Move into…</button>
						<button class="flex items-center gap-1 rounded-lg px-3 py-1.5 {ps.isEmpty(here.id) ? 'bg-error-600/20 text-error-300' : 'text-neutral-600'}" onclick={() => (ps.sheet = 'delete')}><Trash2 size={15} /> Delete{ps.isEmpty(here.id) ? '' : ' (only when empty)'}</button>
					</div>
				</div>
			{:else}
				<div class="mb-1 flex items-center gap-2">
					<h2 class="flex-1 text-h2 text-neutral-100">{here.name}</h2>
					<button class="flex items-center gap-1 rounded-lg border border-neutral-700 px-2.5 py-1 text-caption text-neutral-300" onclick={() => { name = here.name; ps.editing = true; }}><Pencil size={13} /> Edit</button>
				</div>
			{/if}
			<div class="mb-3 flex items-center gap-3 text-caption text-neutral-400">
				<span class="flex-1">{total} items in {groups.length} place{groups.length === 1 ? '' : 's'}</span>
				{#if gone || ps.showGone}<button class="flex items-center gap-1" onclick={() => (ps.showGone = !ps.showGone)}>{#if ps.showGone}<EyeOff size={13} /> Hide gone{:else}<Eye size={13} /> Gone · {gone}{/if}</button>{/if}
				{#if ps.touch}<button class="text-primary-400" onclick={() => (ps.selecting ? ps.clearSel() : (ps.selecting = true))}>{ps.selecting ? 'Cancel' : 'Select'}</button>{/if}
			</div>

			{#each groups as g (g.id)}
				{@const l = ps.loc(g.id)!}
				{@const closed = ps.collapsed.has(g.id)}
				<section class="mb-3">
					<div class="sticky top-[5.5rem] z-10 flex items-center gap-2 border-b border-neutral-800 bg-neutral-950/95 py-1.5 lg:top-0">
						<button class="text-neutral-500" aria-label="Collapse" onclick={() => toggle(g.id)}>{#if closed}<ChevronRight size={16} />{:else}<ChevronDown size={16} />{/if}</button>
						{#if g.id === ps.locId}
							<span class="flex-1 text-body-sm font-medium text-neutral-300">Directly in {here.name}</span>
						{:else}
							<button class="flex flex-1 items-center gap-1.5 text-left text-body-sm font-medium text-neutral-100" onclick={() => ps.openLoc(g.id)}>{#if l.catchAll}<Inbox size={14} class="text-warning-400" />{/if}{rel(g.id)} <ChevronRight size={13} class="text-neutral-600" /></button>
						{/if}
						<span class="text-caption text-neutral-500">{g.items.length}</span>
						{#if ps.selecting || !ps.touch}<button class="text-caption text-primary-400" onclick={() => ps.selectAll([...ps.sel, ...g.items.map((i) => i.id)])}>All</button>{/if}
					</div>
					{#if !closed}
						{#each g.items as i (i.id)}<ItemRow {i} />{/each}
						{#if !g.items.length}<div class="px-2 py-2 text-caption text-neutral-600">{ps.isEmpty(g.id) ? 'Empty' : 'Nothing directly here'}</div>{/if}
					{/if}
				</section>
			{/each}

			{#if !ps.selecting}
				<div class="fixed inset-x-0 bottom-16 z-30 border-t border-neutral-800 bg-neutral-950/95 p-2 lg:static lg:mt-4 lg:border-0 lg:bg-transparent lg:p-0">
					<div class="mx-auto flex max-w-2xl gap-2">
						<span class="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary-600 py-2.5 text-body-sm font-medium text-white"><Plus size={16} /> Add here</span>
						{#if ps.touch}
							<button class="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-neutral-700 py-2.5 text-body-sm text-neutral-200" onclick={() => ps.startOnboarding(ps.locId)}><Layers size={16} /> Scan shelf</button>
							<span class="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-neutral-700 py-2.5 text-body-sm text-neutral-200"><ArrowRightLeft size={16} /> Move here</span>
						{/if}
					</div>
				</div>
			{/if}
		</div>
		<div class="hidden lg:block"><div class="sticky top-5"><LocParts part="detail" /></div></div>
	</div>
{/if}
