<script lang="ts">
	/**
	 * PROTOTYPE variant B, "Column drill" (branch prototype/locations-tree, throwaway).
	 * One level at a time. Phone: the trail is a stack of divider tabs at the top (tap one to go back up),
	 * under it the current level's card with Open page, then its children as a drawer; a chevron drills,
	 * the name opens the page. Desk: Finder-style columns, one per level, the last column a preview card.
	 * Filtering switches to a flat list of matches with their paths.
	 */
	import { ChevronRight, Inbox, Plus, Search, X, ArrowRight } from 'lucide-svelte';
	import {
		p,
		TREE,
		byId,
		nested,
		lentIn,
		subCount,
		isEmpty,
		filterTree,
		openPage,
		type Loc,
	} from './state.svelte';

	let { device }: { device: 'phone' | 'desk' } = $props();
	const f = $derived(filterTree(p.q));
	const filtering = $derived(p.q.trim().length > 0);
	const trailLocs = $derived(p.trail.map((id) => byId(id).loc));
	const current = $derived(trailLocs.at(-1));
	const level = $derived(current ? (current.children ?? []) : TREE);
	/** desk columns: the top level, then the children of every location on the trail */
	const columns = $derived([
		{ parent: null as Loc | null, list: TREE },
		...trailLocs.filter((l) => l.children?.length).map((l) => ({ parent: l, list: l.children! })),
	]);

	function drill(l: Loc, depth: number) {
		p.trail = [...p.trail.slice(0, depth), l.id];
	}
	function up(depth: number) {
		p.trail = p.trail.slice(0, depth);
	}
</script>

{#snippet count(l: Loc)}
	<span class="cnt"
		>{#if isEmpty(l)}<em>empty</em>{:else}{nested(l)}{/if}</span
	>
{/snippet}

{#snippet preview(l: Loc)}
	{@const fl = byId(l.id)}
	<article class="pcard stock">
		<div class="c-title">
			<span
				>{l.name}{#if l.catchAll}<Inbox size={15} strokeWidth={2} class="ca" />{/if}</span
			><span class="pathlet">{fl.path.join(' › ') || 'Top level'}</span>
		</div>
		<p class="counts typed">
			{nested(l)} items{#if lentIn(l)}
				· {lentIn(l)} lent out{/if}{#if subCount(l)}
				· {subCount(l)} inside{/if}
		</p>
		{#if l.hues?.length}
			<div class="strip">
				{#each l.hues as h, i (i)}<span class="photo" style="width:34px;height:34px;--h:{h}"
					></span>{/each}
			</div>
		{/if}
		<div class="pact">
			<button class="btn-brass md" onclick={() => openPage(l.id)}
				>Open page <ArrowRight size={16} strokeWidth={2.5} /></button
			>
			<button class="btn-line sm"><Plus size={14} strokeWidth={2.5} /> New inside</button>
		</div>
	</article>
{/snippet}

<div class="b {device}">
	<label class="search filt"
		><Search size={18} strokeWidth={2} /><input
			placeholder="Find a location"
			bind:value={p.q}
		/>{#if filtering}<button onclick={() => (p.q = '')} aria-label="Clear"><X size={16} /></button
			>{/if}</label
	>

	{#if filtering}
		<div class="drawer stock flat">
			{#each f.matches as m (m.loc.id)}
				<button class="entry" onclick={() => openPage(m.loc.id)}>
					<span class="e-text">
						<span class="lname-t"
							>{m.loc.name}{#if m.loc.catchAll}
								<Inbox size={14} class="ca" />{/if}</span
						>
						<span class="e-sub">{m.path.join(' › ') || 'Top level'}</span>
					</span>
					{@render count(m.loc)}
				</button>
			{:else}
				<p class="none">No location called that.</p>
			{/each}
		</div>
	{:else if device === 'phone'}
		<!-- the trail as stacked divider tabs -->
		<nav class="trail">
			<button class="ttab" class:cur={p.trail.length === 0} onclick={() => up(0)} style="--i:0"
				>All locations</button
			>
			{#each trailLocs as l, i (l.id)}
				<button
					class="ttab"
					class:cur={i === trailLocs.length - 1}
					onclick={() => up(i + 1)}
					style="--i:{i + 1}">{l.name}</button
				>
			{/each}
		</nav>
		{#if current}{@render preview(current)}{/if}
		<div class="drawer stock">
			{#each level as l (l.id)}
				<div class="lrow">
					<button class="lname" onclick={() => openPage(l.id)}>
						<span class="lname-t">{l.name}</span>
						{#if l.catchAll}<Inbox size={15} strokeWidth={2} class="ca" />{/if}
					</button>
					{@render count(l)}
					{#if l.children?.length}
						<button
							class="drill"
							aria-label="Show what's inside {l.name}"
							onclick={() => drill(l, p.trail.length)}
							><span class="typed">{l.children.length}</span><ChevronRight
								size={18}
								strokeWidth={2}
							/></button
						>
					{:else}
						<span class="drill none"></span>
					{/if}
				</div>
			{:else}
				<p class="none">Nothing inside.</p>
			{/each}
		</div>
		{#if !current}<button class="btn-line newtop"
				><Plus size={16} strokeWidth={2.5} /> New location</button
			>{/if}
	{:else}
		<!-- desk: columns -->
		<div class="cols scroll">
			{#each columns as c, ci (c.parent?.id ?? 'top')}
				<div class="colm">
					<div class="col-h">{c.parent?.name ?? 'All locations'}</div>
					<div class="col-list stock">
						{#each c.list as l (l.id)}
							{@const sel = p.trail[ci] === l.id}
							<button
								class="crow"
								class:sel
								onclick={() => drill(l, ci)}
								ondblclick={() => openPage(l.id)}
							>
								<span class="lname-t">{l.name}</span>
								{#if l.catchAll}<Inbox size={14} strokeWidth={2} class="ca" />{/if}
								{@render count(l)}
								<span class="chv"
									>{#if l.children?.length}<ChevronRight size={16} strokeWidth={2} />{/if}</span
								>
							</button>
						{/each}
						<button class="crow add"
							><Plus size={14} strokeWidth={2.5} /> New {c.parent ? 'inside' : 'location'}</button
						>
					</div>
				</div>
			{/each}
			{#if current}<div class="colm prev">
					{@render preview(current)}
					<p class="dbl">Double-click a row to open its page.</p>
				</div>{/if}
		</div>
	{/if}
</div>

<style>
	.b {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-height: 0;
	}
	.b.desk {
		height: 100%;
	}
	.filt {
		min-height: 46px;
	}
	.b.desk .filt {
		max-width: 420px;
	}
	.filt button {
		color: var(--ink-3);
		display: grid;
		place-items: center;
	}
	.cnt {
		min-width: 44px;
		text-align: right;
		font-family: 'Courier Prime', monospace;
		font-weight: 700;
		font-size: 14px;
	}
	.cnt em {
		font-style: normal;
		font-family: 'Libre Franklin', sans-serif;
		font-weight: 500;
		font-size: 12px;
		color: var(--ink-3);
	}
	.b :global(.ca) {
		color: var(--brass-ink);
		flex-shrink: 0;
	}
	.lname-t {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
		font-size: 15px;
	}
	.flat .lname-t {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.none {
		margin: 10px 4px;
		color: var(--ink-3);
		font-size: 14px;
	}

	/* phone trail: tabs stacked like guide cards, each one a step further in */
	.trail {
		display: flex;
		flex-direction: column;
		gap: 0;
	}
	.ttab {
		align-self: flex-start;
		margin-left: calc(var(--i) * 14px);
		min-height: 36px;
		padding: 0 14px;
		border-radius: 6px 6px 0 0;
		background: var(--tab);
		color: var(--tab-ink);
		font-weight: 700;
		font-size: 14px;
		border-bottom: 1px solid var(--ground);
	}
	.ttab.cur {
		background: var(--brass);
		color: var(--on-brass);
		font-weight: 800;
	}

	.pcard {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 10px 14px 14px;
		border: 1px solid var(--edge);
		border-radius: 4px;
		box-shadow: var(--sh-card);
	}
	.pcard .c-title {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		padding-bottom: 6px;
		border-bottom: 1.5px solid var(--redrule);
		font-weight: 800;
		font-size: 18px;
	}
	.pcard .c-title > span:first-child {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.pathlet {
		font-size: 12px;
		font-weight: 500;
		color: var(--ink-3);
	}
	.counts {
		margin: 0;
		font-size: 14px;
		color: var(--ink-2);
	}
	.strip {
		display: flex;
		gap: 6px;
	}
	.pact {
		display: flex;
		gap: 10px;
		align-items: center;
		flex-wrap: wrap;
	}

	.drawer {
		padding: 2px 10px;
	}
	.lrow {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 50px;
	}
	.lrow + .lrow {
		border-top: 1px solid var(--ruled);
	}
	.lname {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 48px;
	}
	.drill {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		min-width: 56px;
		min-height: 44px;
		justify-content: flex-end;
		color: var(--ink-2);
		font-size: 13px;
		border-left: 1px solid var(--ruled);
	}
	.drill.none {
		border-left-color: transparent;
	}
	.newtop {
		align-self: flex-start;
	}
	.flat .entry {
		padding: 10px 0;
	}

	/* desk columns */
	.cols {
		flex: 1;
		min-height: 0;
		display: flex;
		gap: 14px;
		align-items: flex-start;
		overflow-x: auto;
		padding-bottom: 72px;
	}
	.colm {
		flex: 0 0 250px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.colm.prev {
		flex-basis: 320px;
	}
	.col-h {
		font-size: 12px;
		font-weight: 800;
		color: var(--tab-ink);
		background: var(--tab);
		align-self: flex-start;
		padding: 4px 10px;
		border-radius: 6px 6px 0 0;
		margin-bottom: -6px;
	}
	.col-list {
		padding: 4px;
		border: 1px solid var(--edge);
		border-radius: 0 4px 4px 4px;
	}
	.crow {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		min-height: 40px;
		padding: 0 8px;
		border-radius: 3px;
	}
	.crow .lname-t {
		flex: 1;
		min-width: 0;
		font-size: 14px;
		-webkit-line-clamp: 1;
		line-clamp: 1;
	}
	.crow:hover {
		background: color-mix(in oklab, var(--ink) 6%, transparent);
	}
	.crow.sel {
		background: var(--brass-wash);
	}
	.chv {
		width: 16px;
		color: var(--ink-3);
		display: grid;
		place-items: center;
	}
	.crow.add {
		color: var(--brass-ink);
		font-weight: 600;
		font-size: 13px;
		border-top: 1px dashed var(--ruled);
		border-radius: 0;
		margin-top: 2px;
	}
	.dbl {
		margin: 2px 4px;
		font-size: 12px;
		color: var(--ink-3);
	}
</style>
