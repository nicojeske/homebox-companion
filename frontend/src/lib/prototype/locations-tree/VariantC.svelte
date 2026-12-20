<script lang="ts">
	/**
	 * PROTOTYPE variant C, "Room cards" (branch prototype/locations-tree, throwaway).
	 * Every top-level location (a room) is an index card: the name and count on the head line over the
	 * red rule, a strip of item photos, then its outline. Direct children are ruled rows; anything deeper
	 * is a typed run of links under its row ("Top 3 · Box 3 · Christmas 19"). Phone stacks the cards,
	 * the desk lays them out in three columns. Filtering keeps only rooms with a match, matches marked.
	 */
	import { Inbox, Plus, Search, X } from 'lucide-svelte';
	import {
		p,
		TREE,
		nested,
		lentIn,
		isEmpty,
		filterTree,
		openPage,
		flatten,
		type Loc,
	} from './state.svelte';

	let { device }: { device: 'phone' | 'desk' } = $props();
	const f = $derived(filterTree(p.q));
	const filtering = $derived(p.q.trim().length > 0);
	const rooms = $derived(TREE.filter((r) => f.keep.has(r.id)));
	const deeper = (l: Loc) => flatten(l.children ?? [], 0, []);
</script>

{#snippet cnt(l: Loc)}
	{#if isEmpty(l)}<em class="empty">empty</em>{:else}<b class="n">{nested(l)}</b>{/if}
{/snippet}

<div class="c {device}">
	<div class="tools">
		<label class="search filt"
			><Search size={18} strokeWidth={2} /><input
				placeholder="Filter locations"
				bind:value={p.q}
			/>{#if filtering}<button onclick={() => (p.q = '')} aria-label="Clear"><X size={16} /></button
				>{/if}</label
		>
	</div>

	<div class="cards">
		{#each rooms as r (r.id)}
			<article class="room stock">
				<button class="head" onclick={() => openPage(r.id)}>
					<span class="rn" class:hit={f.hit.has(r.id) && filtering}>{r.name}</span>
					<span class="rc typed"
						>{nested(r)} items{#if lentIn(r)}
							· {lentIn(r)} lent{/if}</span
					>
				</button>
				{#if r.hues?.length && !filtering}
					<div class="strip">
						{#each r.hues as h, i (i)}<span class="photo" style="width:30px;height:30px;--h:{h}"
							></span>{/each}{#if r.direct}<span class="direct">{r.direct} directly here</span>{/if}
					</div>
				{/if}
				{#if r.children?.length}
					<div class="otl">
						{#each r.children.filter((c) => f.keep.has(c.id)) as c (c.id)}
							<div class="o-row">
								<button
									class="o-name"
									class:hit={filtering && f.hit.has(c.id)}
									onclick={() => openPage(c.id)}
								>
									{c.name}{#if c.catchAll}<Inbox size={14} strokeWidth={2} class="ca" />{/if}
								</button>
								{@render cnt(c)}
							</div>
							{#if c.children?.length}
								<div class="o-deep">
									{#each deeper(c).filter((d) => f.keep.has(d.loc.id)) as d, i (d.loc.id)}
										{#if i > 0}<span class="sep">·</span>{/if}
										<button
											class="d-link"
											class:hit={filtering && f.hit.has(d.loc.id)}
											style="--dd:{d.depth}"
											onclick={() => openPage(d.loc.id)}
											>{#if d.depth > 0}›
											{/if}{d.loc.name} <span class="dn">{nested(d.loc) || '–'}</span></button
										>
									{/each}
								</div>
							{/if}
						{/each}
						{#if !filtering}<button class="o-add"
								><Plus size={13} strokeWidth={2.5} /> New inside {r.name}</button
							>{/if}
					</div>
				{:else if !filtering}
					<div class="otl">
						<p class="nothing">No sub-locations.</p>
						<button class="o-add"><Plus size={13} strokeWidth={2.5} /> New inside {r.name}</button>
					</div>
				{/if}
				<span class="rod" aria-hidden="true"></span>
			</article>
		{/each}
		{#if !filtering}
			<button class="room newroom"
				><Plus size={20} strokeWidth={2.5} /><span>New location</span><em
					>at the top level, like a room</em
				></button
			>
		{/if}
	</div>
</div>

<style>
	.c {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.filt {
		min-height: 46px;
	}
	.c.desk .filt {
		max-width: 420px;
	}
	.filt button {
		color: var(--ink-3);
		display: grid;
		place-items: center;
	}
	.cards {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.c.desk .cards {
		display: block;
		columns: 3 300px;
		column-gap: 18px;
	}
	.c.desk .room {
		break-inside: avoid;
		margin-bottom: 18px;
	}
	.room {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 10px 14px 22px;
		border: 1px solid var(--edge);
		border-radius: 4px;
		box-shadow: var(--sh-card);
		width: 100%;
	}
	.head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
		padding-bottom: 6px;
		border-bottom: 1.5px solid var(--redrule);
	}
	.rn {
		font-weight: 800;
		font-size: 20px;
		letter-spacing: -0.01em;
	}
	.rc {
		font-size: 13px;
		color: var(--ink-2);
		white-space: nowrap;
	}
	.strip {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.direct {
		margin-left: 6px;
		font-size: 12px;
		color: var(--ink-3);
	}
	.otl {
		display: flex;
		flex-direction: column;
	}
	.o-row {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 40px;
		border-bottom: 1px solid var(--ruled);
	}
	.o-name {
		flex: 1;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 40px;
		font-weight: 600;
		font-size: 15px;
	}
	.o-row .n {
		font-family: 'Courier Prime', monospace;
		font-size: 14px;
	}
	.empty {
		font-style: normal;
		font-size: 12px;
		color: var(--ink-3);
	}
	.o-deep {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 6px;
		padding: 4px 0 8px 14px;
		border-bottom: 1px solid var(--ruled);
		font-family: 'Courier Prime', monospace;
		font-size: 13px;
		color: var(--ink-2);
	}
	.d-link {
		min-height: 28px;
		text-decoration: underline;
		text-decoration-color: var(--ink-3);
		text-underline-offset: 3px;
	}
	.dn {
		color: var(--ink-3);
		text-decoration: none;
	}
	.sep {
		color: var(--ink-3);
	}
	.c :global(.ca) {
		color: var(--brass-ink);
	}
	.hit {
		background: var(--brass-wash);
		box-shadow: 0 0 0 3px var(--brass-wash);
		border-radius: 2px;
	}
	.o-add {
		align-self: flex-start;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		min-height: 36px;
		margin-top: 4px;
		color: var(--brass-ink);
		font-weight: 600;
		font-size: 13px;
	}
	.nothing {
		margin: 4px 0 0;
		font-size: 13px;
		color: var(--ink-3);
	}
	.newroom {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		min-height: 110px;
		border: 1.5px dashed var(--ink-3);
		border-radius: 4px;
		color: var(--brass-ink);
		font-weight: 700;
		box-shadow: none;
		background: none;
	}
	.newroom em {
		font-style: normal;
		font-weight: 500;
		font-size: 12px;
		color: var(--ink-3);
	}
</style>
