<script lang="ts">
	/**
	 * PROTOTYPE variant A, "Drawer tree" (branch prototype/locations-tree, throwaway).
	 * The whole structure in one drawer: indented rows with a chevron to expand and the name to open the
	 * page. Top levels open one level deep. Filtering prunes to the matches and their ancestors, all
	 * expanded. On the desk the same list gains columns (items, lent out, sub-locations).
	 */
	import { ChevronRight, ChevronDown, Inbox, Plus, Search, X } from 'lucide-svelte';
	import {
		p,
		TREE,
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
	const isOpen = (id: string) => filtering || p.open.has(id);
	function toggle(id: string) {
		const s = new Set(p.open);
		if (s.has(id)) s.delete(id);
		else s.add(id);
		p.open = s;
	}
	function hl(name: string) {
		const s = p.q.trim().toLowerCase();
		const i = s ? name.toLowerCase().indexOf(s) : -1;
		return i < 0
			? [name, '', '']
			: [name.slice(0, i), name.slice(i, i + s.length), name.slice(i + s.length)];
	}
</script>

{#snippet row(l: Loc, depth: number)}
	{#if f.keep.has(l.id)}
		{@const kids = l.children ?? []}
		{@const parts = hl(l.name)}
		<div class="row" class:top={depth === 0} style="--d:{depth}">
			{#if kids.length}
				<button
					class="chev"
					aria-label={isOpen(l.id) ? 'Collapse' : 'Expand'}
					onclick={() => toggle(l.id)}
				>
					{#if isOpen(l.id)}<ChevronDown size={18} strokeWidth={2} />{:else}<ChevronRight
							size={18}
							strokeWidth={2}
						/>{/if}
				</button>
			{:else}
				<span class="chev leaf" aria-hidden="true"></span>
			{/if}
			<button class="nm" class:dim={filtering && !f.hit.has(l.id)} onclick={() => openPage(l.id)}>
				<span
					>{parts[0]}{#if parts[1]}<mark>{parts[1]}</mark>{/if}{parts[2]}</span
				>
				{#if l.catchAll}<span class="ca" title="Catch-all location"
						><Inbox size={15} strokeWidth={2} /></span
					>{/if}
			</button>
			{#if device === 'desk'}
				<span class="col">{lentIn(l) || ''}</span>
				<span class="col">{subCount(l) || ''}</span>
			{/if}
			<span class="cnt"
				>{#if isEmpty(l)}<em>empty</em>{:else}{nested(l)}{/if}</span
			>
		</div>
		{#if kids.length && isOpen(l.id)}
			{#each kids as c (c.id)}{@render row(c, depth + 1)}{/each}
		{/if}
		{#if p.creating === l.id}{@render creator(depth + 1)}{/if}
	{/if}
{/snippet}

{#snippet creator(depth: number)}
	<div class="row new" style="--d:{depth}">
		<span class="chev leaf"></span>
		<span class="input-wrap"><input placeholder="New location name" /></span>
		<button class="btn-brass sm">Create</button>
		<button class="icon-btn" aria-label="Cancel" onclick={() => (p.creating = null)}
			><X size={18} /></button
		>
	</div>
{/snippet}

<div class="a {device}">
	<div class="tools">
		<label class="search filt"
			><Search size={18} strokeWidth={2} /><input
				placeholder="Filter locations"
				bind:value={p.q}
			/>{#if filtering}<button onclick={() => (p.q = '')} aria-label="Clear"><X size={16} /></button
				>{/if}</label
		>
		<button class="btn-line" onclick={() => (p.creating = '')}
			><Plus size={16} strokeWidth={2.5} /> {device === 'phone' ? 'New' : 'New location'}</button
		>
	</div>
	{#if filtering}
		<p class="hint">
			{f.matches.length} match{f.matches.length === 1 ? '' : 'es'} · shown inside the rooms they're in
		</p>
	{:else}
		<p class="hint">
			<button
				class="btn-text sm"
				onclick={() =>
					(p.open = new Set(
						TREE.flatMap(function all(l): string[] {
							return [l.id, ...(l.children ?? []).flatMap(all)];
						})
					))}>Expand all</button
			>
			·
			<button class="btn-text sm" onclick={() => (p.open = new Set())}>Collapse all</button>
		</p>
	{/if}

	<div class="drawer stock">
		{#if device === 'desk'}
			<div class="row head">
				<span class="chev leaf"></span><span class="nm">Location</span><span class="col"
					>lent out</span
				><span class="col">inside</span><span class="cnt">items</span>
			</div>
		{/if}
		{#if p.creating === ''}{@render creator(0)}{/if}
		{#each TREE as l (l.id)}{@render row(l, 0)}{/each}
	</div>
	{#if !filtering}<p class="foot">
			Counts include everything inside, gone items left out. <Inbox size={13} /> marks a catch-all.
		</p>{/if}
</div>

<style>
	.a {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.a.desk {
		max-width: 860px;
	}
	.tools {
		display: flex;
		gap: 10px;
		align-items: center;
	}
	.filt {
		flex: 1;
		min-height: 46px;
	}
	.filt button {
		color: var(--ink-3);
		display: grid;
		place-items: center;
	}
	.phone .tools .btn-line {
		padding: 0 10px;
	}
	.hint {
		margin: 0 2px;
		font-size: 13px;
		color: var(--ink-2);
	}
	.hint .btn-text {
		min-height: 28px;
		font-size: 13px;
	}
	.drawer {
		padding: 4px 8px;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 46px;
		padding-left: calc(var(--d) * 22px);
		border-top: 1px solid var(--ruled);
	}
	.row:first-child {
		border-top: 0;
	}
	.row.head {
		min-height: 34px;
		font-size: 12px;
		color: var(--ink-3);
		font-weight: 600;
	}
	.row.head .nm {
		cursor: default;
	}
	.chev {
		display: grid;
		place-items: center;
		width: 36px;
		height: 44px;
		flex-shrink: 0;
		color: var(--ink-2);
	}
	.chev.leaf {
		pointer-events: none;
	}
	.nm {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		font-size: 15px;
		font-weight: 500;
		color: var(--ink);
	}
	.nm span:first-child {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.row.top .nm {
		font-weight: 800;
		font-size: 16px;
	}
	.nm.dim {
		color: var(--ink-3);
	}
	mark {
		background: var(--brass-wash);
		color: var(--ink);
		box-shadow: 0 0 0 2px var(--brass-wash);
		border-radius: 2px;
	}
	.ca {
		display: inline-grid;
		place-items: center;
		color: var(--brass-ink);
	}
	.cnt {
		min-width: 52px;
		text-align: right;
		padding-right: 6px;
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
	.col {
		width: 84px;
		text-align: right;
		font-family: 'Courier Prime', monospace;
		font-size: 14px;
		color: var(--ink-2);
	}
	.row.head .col,
	.row.head .cnt {
		font-family: 'Libre Franklin', sans-serif;
		font-weight: 600;
		font-size: 12px;
		color: var(--ink-3);
	}
	.row.new {
		gap: 8px;
		background: var(--brass-wash);
	}
	.input-wrap {
		flex: 1;
	}
	.input-wrap input {
		width: 100%;
		min-height: 36px;
		padding: 0 10px;
		background: var(--raised);
		border: 1px solid var(--brass-ink);
		border-radius: 4px;
		outline: 0;
	}
	.foot {
		display: flex;
		align-items: center;
		gap: 4px;
		flex-wrap: wrap;
		margin: 4px 2px 0;
		font-size: 12px;
		color: var(--ink-3);
	}
</style>
