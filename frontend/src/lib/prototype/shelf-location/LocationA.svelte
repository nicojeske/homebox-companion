<script lang="ts">
	/**
	 * PROTOTYPE location page A, "Plain list": breadcrumb, name and counts, a row of action chips
	 * (Add here, Scan a shelf here, Move things here, ⋯ for Rename / Move / Delete), sub-location
	 * rows, then the items with a Directly here | Everything inside switch. Desktop: list | detail.
	 */
	import { Plus, Layers, ArrowRightLeft, MoreHorizontal, ChevronRight, FolderTree, Brush, Eye, EyeOff, Inbox } from 'lucide-svelte';
	import { ps } from './state.svelte';
	import ItemRow from './ItemRow.svelte';
	import LocParts from './LocParts.svelte';

	const here = $derived(ps.loc(ps.locId)!);
	const subs = $derived(ps.children(ps.locId));
	const list = $derived(ps.itemsIn(ps.locId, ps.nested));
	const direct = $derived(ps.itemsIn(ps.locId, false, false).length);
	const all = $derived(ps.itemsIn(ps.locId, true, false).length);
	const gone = $derived(ps.goneCount(ps.locId, ps.nested));
	const lent = $derived(ps.itemsIn(ps.locId, true, false).filter((i) => i.state === 'lent').length);
	const problems = $derived(ps.itemsIn(ps.locId, true, false).reduce((n, i) => n + (i.problems ?? 0), 0));
</script>

{#if here}
	<div class="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
		<div>
			<nav class="mb-1 flex flex-wrap items-center gap-1 text-caption text-neutral-500">
				<span>Locations</span>
				{#each ps.chain(ps.locId).slice(0, -1) as l (l.id)}<ChevronRight size={12} /><button class="hover:text-neutral-200" onclick={() => ps.openLoc(l.id)}>{l.name}</button>{/each}
			</nav>
			<h2 class="text-h2 text-neutral-100">{here.name}{#if here.catchAll}<span class="ml-2 rounded-full bg-warning-500/15 px-2 py-0.5 align-middle text-caption text-warning-300">catch-all</span>{/if}</h2>
			<p class="mb-3 text-body-sm text-neutral-400">{all} items · {ps.descendants(ps.locId).length} sub-locations{lent ? ` · ${lent} lent out` : ''}</p>
			<div class="mb-5 flex gap-2 overflow-x-auto pb-1">
				<span class="flex shrink-0 items-center gap-1.5 rounded-full bg-primary-600 px-3 py-1.5 text-body-sm text-white"><Plus size={15} /> Add here</span>
				{#if ps.touch}
					<button class="flex shrink-0 items-center gap-1.5 rounded-full border border-neutral-700 px-3 py-1.5 text-body-sm text-neutral-200" onclick={() => ps.startOnboarding(ps.locId)}><Layers size={15} /> Scan a shelf here</button>
					<span class="flex shrink-0 items-center gap-1.5 rounded-full border border-neutral-700 px-3 py-1.5 text-body-sm text-neutral-200"><ArrowRightLeft size={15} /> Move things here</span>
				{/if}
				{#if problems}<span class="flex shrink-0 items-center gap-1.5 rounded-full border border-warning-500/40 px-3 py-1.5 text-body-sm text-warning-300"><Brush size={15} /> {problems} to fix</span>{/if}
				<button class="flex shrink-0 items-center rounded-full border border-neutral-700 px-2.5 py-1.5 text-neutral-300" aria-label="Location actions" onclick={() => (ps.sheet = 'menu')}><MoreHorizontal size={16} /></button>
			</div>

			{#if subs.length}
				<h3 class="mb-1 text-caption font-semibold uppercase tracking-wide text-neutral-500">Inside {here.name}</h3>
				<div class="mb-5 divide-y divide-neutral-800 rounded-xl border border-neutral-800">
					{#each subs as s (s.id)}
						<button class="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-neutral-900" onclick={() => ps.openLoc(s.id)}>
							{#if s.catchAll}<Inbox size={17} class="text-warning-400" />{:else}<FolderTree size={17} class="text-neutral-500" />{/if}
							<span class="flex-1 text-body-sm text-neutral-100">{s.name}</span>
							<span class="text-caption text-neutral-500">{ps.itemsIn(s.id, true, false).length}{ps.isEmpty(s.id) ? ' · empty' : ''}</span>
							<ChevronRight size={16} class="text-neutral-600" />
						</button>
					{/each}
				</div>
			{/if}

			<div class="mb-2 flex flex-wrap items-center gap-2">
				<div class="flex rounded-lg bg-neutral-900 p-0.5 text-caption">
					<button class="rounded-md px-2.5 py-1 {!ps.nested ? 'bg-neutral-700 text-neutral-100' : 'text-neutral-400'}" onclick={() => (ps.nested = false)}>Directly here · {direct}</button>
					<button class="rounded-md px-2.5 py-1 {ps.nested ? 'bg-neutral-700 text-neutral-100' : 'text-neutral-400'}" onclick={() => (ps.nested = true)}>Everything inside · {all}</button>
				</div>
				<span class="flex-1"></span>
				{#if gone || ps.showGone}<button class="flex items-center gap-1 text-caption text-neutral-400" onclick={() => (ps.showGone = !ps.showGone)}>{#if ps.showGone}<EyeOff size={13} /> Hide gone{:else}<Eye size={13} /> Show gone · {gone}{/if}</button>{/if}
				{#if ps.touch}
					<button class="text-caption text-primary-400" onclick={() => (ps.selecting ? ps.clearSel() : (ps.selecting = true))}>{ps.selecting ? 'Cancel' : 'Select'}</button>
				{/if}
				{#if ps.selecting || !ps.touch}<button class="text-caption text-primary-400" onclick={() => ps.selectAll(list.map((i) => i.id))}>Select all</button>{/if}
			</div>
			{#if list.length}
				<div class="flex flex-col">{#each list as i (i.id)}<ItemRow {i} showPath={ps.nested} />{/each}</div>
			{:else}
				<div class="rounded-xl border border-dashed border-neutral-800 p-6 text-center text-body-sm text-neutral-500">{ps.nested ? 'Nothing in here.' : `Nothing directly in ${here.name}${subs.length ? '; look inside the sub-locations or switch to Everything inside.' : '.'}`}{#if ps.isEmpty(here.id)}<button class="mt-2 block w-full text-error-400" onclick={() => (ps.sheet = 'delete')}>Delete this empty location</button>{/if}</div>
			{/if}
		</div>
		<div class="hidden lg:block"><div class="sticky top-5"><LocParts part="detail" /></div></div>
	</div>
{/if}
