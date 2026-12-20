<script lang="ts">
	/**
	 * PROTOTYPE desk variant A, "Cabinet panes" (branch prototype/desk-light, throwaway).
	 * The phone's night drawer widened as fixed panes: a cabinet-side sidebar whose groups are divider
	 * tabs, the drawer list in one pane and the open item as a full index card lying on the drawer
	 * floor in the next. Cleanup is three panes. The item page is the card plus a two-column form.
	 */
	import {
		Plus, Search, Printer, ListChecks, HandHelping, Archive, MapPin, MessageCircle, Settings,
		ChevronRight, Images, GitCompare, Camera, X, Check, Pencil, Undo2, Truck, Layers
	} from 'lucide-svelte';
	import type { Component } from 'svelte';
	import { dp, item, ITEMS, NAV, NEXT_TAG, SEARCH, KINDS, NOT_TAGGED, DUP_PAIR, isAuto, type Item, type DeskScreen } from './state.svelte';

	let { screen }: { screen: DeskScreen } = $props();
	const SW = 2;
	const ICON: Record<string, Component> = {
		print: Printer as unknown as Component, cleanup: ListChecks as unknown as Component, lent: HandHelping as unknown as Component,
		gone: Archive as unknown as Component, search: Search as unknown as Component, locations: MapPin as unknown as Component,
		chat: MessageCircle as unknown as Component
	};
	const navOn = $derived(screen === 'cleanup' ? 'cleanup' : screen === 'search' || screen === 'item' ? 'search' : '');
	const TITLE: Record<DeskScreen, string> = { home: 'Home', search: 'Search', item: 'Item', cleanup: 'Cleanup' };

	/** the open item's status: the drill follows the switcher, the rest carry their own */
	const stateOf = (it: Item) => (it.id === 'drill' ? dp.itemState : it.state);
	const open = $derived(item(dp.openId));
	const FIELDS: { key: string; label: string; val?: string }[] = $derived([
		{ key: 'name', label: 'Name', val: 'Bosch cordless drill' },
		{ key: 'loc', label: 'Location', val: 'Basement › Workbench' },
		{ key: 'manufacturer', label: 'Manufacturer', val: 'Bosch' },
		{ key: 'model', label: 'Model', val: 'GSR 18V-55' },
		{ key: 'serial', label: 'Serial number' },
		{ key: 'qty', label: 'Quantity', val: '1' },
		{ key: 'from', label: 'Purchased from', val: 'Hornbach' },
		{ key: 'price', label: 'Price' },
		{ key: 'barcode', label: 'Barcode' },
		{ key: 'warranty', label: 'Notes' }
	]);
	const kindOf = $derived(KINDS.find((k) => k.key === dp.kind)!);
</script>

{#snippet photo(it: Item, size: number)}
	{@const Icon = it.icon}
	<span class="photo" style="width:{size}px;height:{size}px;--h:{it.hue}"><Icon size={Math.round(size * 0.5)} strokeWidth={1.6} /></span>
{/snippet}

{#snippet stampFor(it: Item)}
	{@const s = stateOf(it)}
	{#if s === 'lent'}<span class="stamp due">Due 4 Jan 2027</span>{/if}
	{#if s === 'overdue'}<span class="stamp late">Overdue · 19 days</span>{/if}
	{#if s === 'gone'}<span class="stamp gone">Withdrawn · sold</span>{/if}
{/snippet}

{#snippet mini(it: Item)}
	{@const s = stateOf(it)}
	{#if s === 'lent'}<span class="mini-stamp due">Lent</span>{:else if s === 'overdue'}<span class="mini-stamp">Overdue</span>{:else if s === 'gone'}<span class="mini-stamp gone">Gone</span>{/if}
{/snippet}

{#snippet entry(it: Item, sub: string, onclick?: () => void, selected = false)}
	<button class="entry" class:sel={selected} {onclick}>
		{@render photo(it, 42)}
		<span class="e-text">
			<span class="e-name">{it.name}{#if it.qty}<span class="qty">{it.qty} pcs</span>{/if}</span>
			<span class="e-sub">{sub}</span>
		</span>
		<span class="e-right">
			<span class="callno" class:auto={isAuto(it.tag)}>{it.tag}</span>
			{@render mini(it)}
		</span>
	</button>
{/snippet}

<!-- the full index card, as on the phone's item page -->
{#snippet fullCard(it: Item)}
	<article class="bigcard stock" class:withdrawn={stateOf(it) === 'gone'}>
		<div class="bc-head"><span class="callno lg" class:auto={isAuto(it.tag)}>{it.tag}</span><span class="bc-kind">{it.tags.join(' · ') || 'No tags'}</span></div>
		<div class="bc-main">
			<div>
				<h2 class="name">{it.name}</h2>
				<div class="path"><a href="#loc">Home</a>{#each it.path as p (p)}<ChevronRight size={13} /><a href="#loc">{p}</a>{/each}</div>
			</div>
			{@render photo(it, 96)}
		</div>
		<div class="lines">
			<div class="ln"><span>Manufacturer</span>{#if it.manufacturer}<b>{it.manufacturer}</b>{:else}<b class="empty">+ add</b>{/if}</div>
			<div class="ln"><span>Model</span>{#if it.model}<b>{it.model}</b>{:else}<b class="empty">+ add</b>{/if}</div>
			<div class="ln"><span>Added</span><b>{it.added} 2026</b></div>
		</div>
		<div class="strip">{@render photo(it, 40)}<button class="add-photo" aria-label="Add photo"><Camera size={16} strokeWidth={SW} /></button></div>
		<span class="rod" aria-hidden="true"></span>
		{@render stampFor(it)}
	</article>
{/snippet}

{#snippet statusSlip(it: Item)}
	{@const s = stateOf(it)}
	{#if s === 'lent' || s === 'overdue'}
		<div class="slip {s}">
			<p>With <b>{it.id === 'drill' ? 'Jonas' : it.note?.split(' · ')[0]}</b> since 12 Nov · due back {s === 'overdue' ? '1 Dec' : '4 Jan'}{#if s === 'overdue'}<span class="late-t"> · 19 days overdue</span>{/if}</p>
			<div><button class="btn-brass md">Returned</button></div>
		</div>
	{:else if s === 'gone'}
		<div class="slip gone">
			<p>Sold, 19 Dec 2026</p>
			<div><button class="btn-brass md">Not gone after all</button></div>
		</div>
	{/if}
{/snippet}

{#snippet actions(it: Item)}
	{@const s = stateOf(it)}
	<div class="chips">
		<button class="chip"><Truck size={15} strokeWidth={SW} /> Move</button>
		{#if s === 'home'}<button class="chip">Lend…</button>{/if}
		{#if s !== 'gone'}<button class="chip">Gone…</button>{/if}
		<button class="chip faint"><Images size={15} strokeWidth={SW} /> Fill empty fields from photos</button>
	</div>
{/snippet}

<div class="a">
	<!-- sidebar: the cabinet side, groups as divider tabs -->
	<aside class="side">
		<div class="brand"><span class="mark">HB</span><span>Homebox <em>Companion</em></span></div>
		<button class="btn-brass add"><Plus size={18} strokeWidth={2.75} /> Add item</button>
		<nav class="scroll">
			<button class="nav-home" class:on={screen === 'home'}>Home</button>
			{#each NAV as g (g.group)}
				<div class="grp"><span class="gt">{g.group}</span></div>
				{#each g.entries as e (e.key)}
					{@const Icon = ICON[e.key]}
					<button class="nav" class:on={navOn === e.key}>
						<Icon size={18} strokeWidth={SW} />
						<span class="nl">{e.label}</span>
						{#if e.late}<span class="late-n">{e.late.split(' ')[0]} late</span>{/if}
						{#if e.count}<span class="nc" class:typed={e.key === 'print'}>{e.count}</span>{/if}
					</button>
				{/each}
			{/each}
		</nav>
		<div class="side-foot">
			<div class="printer"><span class="pdot"></span> M110 ready · <span class="typed">next {NEXT_TAG}</span></div>
			<button class="nav"><Settings size={18} strokeWidth={SW} /><span class="nl">Settings</span></button>
		</div>
	</aside>

	<section class="main">
		<header class="top">
			<h1>{TITLE[screen]}</h1>
			<label class="search top-search"><Search size={18} strokeWidth={SW} />{#if screen === 'search'}<span><b>{SEARCH.query}</b></span>{:else}<span>Search the catalogue</span>{/if}<kbd>/</kbd></label>
		</header>

		{#if screen === 'home'}
			<div class="home scroll">
				<div class="col">
					<h2 class="sec"><span class="t">Needs attention</span></h2>
					<div class="pair">
						<button class="icard stock">
							<span class="c-title">Cleanup</span>
							<span class="num">12</span>
							<span class="c-sub">to fix · Basement 5 · Office 4 · Garage 2 · Kitchen 1</span>
						</button>
						<button class="icard stock">
							<span class="c-title">Loans<span class="mini-stamp">Overdue</span></span>
							<span class="num late">1 <small>of 3</small></span>
							<span class="c-sub">overdue · Bosch cordless drill · Jonas · 19 days</span>
						</button>
					</div>
					<div class="resume stock">
						<Pencil size={18} strokeWidth={SW} />
						<div class="e-text"><div class="r-t">Resume draft</div><div class="e-sub">Quick-add · “Label printer roll” · Office › Desk drawer · 2 photos</div></div>
						<button class="btn-line">Resume</button>
					</div>
					<h2 class="sec"><span class="t">Shortcuts</span></h2>
					<div class="dividers">
						<button class="divider"><span class="tab"><Printer size={14} strokeWidth={SW} /> Print</span><span class="d-body stock">Print tags <em>next {NEXT_TAG}</em></span></button>
						<button class="divider"><span class="tab"><MapPin size={14} strokeWidth={SW} /> Places</span><span class="d-body stock">Locations <em>34 places</em></span></button>
						<button class="divider"><span class="tab"><Layers size={14} strokeWidth={SW} /> Bulk</span><span class="d-body stock">Select in search <em>move · tag · print</em></span></button>
					</div>
					<h2 class="sec"><span class="t">Recent places</span></h2>
					<div class="places">
						{#each [['Basement', 'Shelf B'], ['Office', 'Cable box'], ['Garage', 'Wall rack'], ['Kitchen', 'Lower cupboard']] as p (p.join())}
							<button class="place-tab stock"><span>{p[0]}</span><b>{p[1]}</b></button>
						{/each}
					</div>
				</div>
				<div class="col">
					<h2 class="sec"><span class="t">Recently added<em>8</em></span><span class="gw">Bulbs — Cast iron pot</span></h2>
					<div class="drawer stock">
						{#each ['bulbs', 'hdmi', 'tent', 'phones', 'drill2', 'hammer', 'wrench', 'pot'] as id (id)}
							{@const it = item(id)}
							{@render entry(it, it.path.join(' › '))}
						{/each}
					</div>
				</div>
			</div>
		{:else if screen === 'search'}
			<div class="split">
				<div class="listpane">
					<div class="filters">
						<button class="chip on">Tag: Tools <X size={14} strokeWidth={SW} /></button>
						<button class="chip">Location</button>
						<button class="chip">Lent out</button>
						<button class="chip">Gone</button>
					</div>
					<h2 class="sec"><span class="t">{SEARCH.results.length} results</span><span class="gw">Bosch — Socket wrench</span></h2>
					<div class="drawer stock scroll listscroll">
						{#each SEARCH.results as id (id)}
							{@const it = item(id)}
							{@render entry(it, it.path.join(' › '), () => (dp.openId = id), dp.openId === id)}
						{/each}
					</div>
				</div>
				<div class="detailpane scroll">
					<div class="detail">
						<div class="d-top"><span class="d-hint">Open in its own page</span><button class="icon-btn" aria-label="Close"><X size={20} strokeWidth={SW} /></button></div>
						{@render fullCard(open)}
						{@render actions(open)}
						{@render statusSlip(open)}
						{#if open.id === 'drill' && stateOf(open) !== 'gone'}
							<h2 class="sec"><span class="t">Needs a look<em>1</em></span></h2>
							<div class="note">
								<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
								<div class="note-act"><button class="btn-line"><GitCompare size={15} strokeWidth={SW} /> Compare</button><button class="btn-text">Not a duplicate</button></div>
							</div>
						{/if}
					</div>
				</div>
			</div>
		{:else if screen === 'item'}
			{@const it = item('drill')}
			<div class="itempage scroll">
				<div class="ip-left">
					{@render fullCard(it)}
					{@render actions(it)}
					{@render statusSlip(it)}
					{#if stateOf(it) !== 'gone'}
						<h2 class="sec"><span class="t">Needs a look<em>1</em></span></h2>
						<div class="note">
							<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
							<div class="note-act"><button class="btn-line"><GitCompare size={15} strokeWidth={SW} /> Compare</button><button class="btn-text">Not a duplicate</button></div>
						</div>
					{/if}
				</div>
				<div class="ip-right">
					<h2 class="sec"><span class="t">Details</span><span class="gw">click a line to edit</span></h2>
					<div class="form stock">
						{#each FIELDS as f (f.key)}
							<div class="fl" class:wide={f.key === 'name' || f.key === 'warranty'}>
								<span class="fl-l">{f.label}</span>
								{#if dp.editing === f.key}
									<div class="fl-edit">
										<input class="input" value={f.val ?? ''} placeholder={f.label} />
										<button class="btn-brass sm" onclick={() => (dp.editing = null)}><Check size={16} strokeWidth={2.5} /> Save</button>
										<button class="btn-text" onclick={() => (dp.editing = null)}>Cancel</button>
									</div>
								{:else if f.val}
									<button class="fl-v" onclick={() => (dp.editing = f.key)}><b class="typed">{f.val}</b><Pencil size={14} strokeWidth={SW} /></button>
								{:else}
									<button class="fl-add" onclick={() => (dp.editing = f.key)}>+ {f.label}</button>
								{/if}
							</div>
						{/each}
					</div>
					<h2 class="sec"><span class="t">Tag and tags</span></h2>
					<div class="drawer stock">
						<div class="kv"><span>Asset tag</span><b>{it.tag}</b><button class="btn-text"><Printer size={15} strokeWidth={SW} /> Reprint</button></div>
						<div class="kv"><span>Tags</span><span class="tags"><em>Tools</em><em>Power tools</em></span><button class="btn-text">Edit</button></div>
					</div>
					<h2 class="sec"><span class="t">Photos<em>2</em></span></h2>
					<div class="drop">
						{@render photo(it, 72)}{@render photo(item('wrench'), 72)}
						<span class="drop-zone"><Images size={18} strokeWidth={SW} /> Drop, paste or choose photos</span>
					</div>
					<div class="isolated"><button class="danger">Delete item</button></div>
				</div>
			</div>
		{:else}
			<div class="three">
				<div class="kinds scroll">
					<p class="k-lead"><b>12 things to look at.</b> Nothing here blocks anything.</p>
					<button class="btn-line one">All 12 one at a time</button>
					{#each [['walk', 'Walk a room'], ['desk', 'At the desk']] as g (g[0])}
						<h2 class="sec"><span class="t">{g[1]}</span></h2>
						<div class="drawer stock">
							{#each KINDS.filter((k) => k.group === g[0]) as k (k.key)}
								<button class="krow" class:sel={dp.kind === k.key} onclick={() => (dp.kind = k.key)}>
									<span>{k.label}</span>
									{#if k.count}<b class="count inline">{k.count}</b>{:else}<Check size={16} strokeWidth={2.5} />{/if}
								</button>
							{/each}
						</div>
					{/each}
					<button class="btn-text dismissed">Show 3 dismissed</button>
				</div>
				<div class="klist scroll">
					<h2 class="sec"><span class="t">{kindOf.label}<em>{kindOf.count}</em></span></h2>
					{#if dp.kind === 'duplicate'}
						<div class="drawer stock">
							<div class="grp-row"><span>Bosch cordless drill · Cordless drill 18V</span></div>
							{#each DUP_PAIR as id (id)}
								{@const it = item(id)}
								{@render entry(it, it.path.join(' › '), undefined, true)}
							{/each}
						</div>
						<p class="why">Same manufacturer, similar name.</p>
					{:else}
						{#each NOT_TAGGED as r (r.room)}
							<div class="room-h"><b>{r.room}</b><span class="rc">{r.items.length}</span><span class="grow"></span><button class="btn-text">Select all</button><button class="btn-text">1 by 1</button></div>
							<div class="drawer stock">
								{#each r.items as id (id)}
									{@const it = item(id)}
									{@render entry(it, it.path.join(' › '), undefined, id === 'drill2')}
								{/each}
							</div>
						{/each}
					{/if}
				</div>
				<div class="kfix scroll">
					<div class="d-top"><span class="d-hint">{dp.kind === 'duplicate' ? 'Compare and keep one' : 'Fix it here'}</span><button class="icon-btn" aria-label="Close"><X size={20} strokeWidth={SW} /></button></div>
					{#if dp.kind === 'duplicate'}
						<div class="compare">
							{#each DUP_PAIR as id (id)}
								{@const it = item(id)}
								<div class="cmp">
									<article class="icard stock">
										<span class="c-title"><span class="callno" class:auto={isAuto(it.tag)}>{it.tag}</span>{@render mini(it)}</span>
										<span class="cmp-main">{@render photo(it, 64)}<span class="e-name">{it.name}</span></span>
										<span class="c-sub">{it.path.join(' › ')}</span>
										<span class="cmp-lines">
											<span class="ln"><span>Manufacturer</span><b>{it.manufacturer ?? '—'}</b></span>
											<span class="ln"><span>Model</span><b>{it.model ?? '—'}</b></span>
											<span class="ln"><span>Tags</span><b>{it.tags.join(', ')}</b></span>
										</span>
									</article>
									<button class="btn-brass md">Keep this one</button>
								</div>
							{/each}
						</div>
						<div class="cmp-foot"><button class="btn-text">Not duplicates</button><span class="d-hint">Keeping one moves its photos and fields over, then deletes the other.</span></div>
					{:else}
						{@const it = item('drill2')}
						<article class="icard stock fixcard">
							<span class="c-title"><span class="callno auto">{it.tag}</span><span class="bc-kind">automatic, not tagged</span></span>
							<span class="cmp-main">{@render photo(it, 64)}<span><span class="e-name">{it.name}</span><span class="c-sub">{it.path.join(' › ')}</span></span></span>
						</article>
						<h2 class="sec"><span class="t">Needs a look<em>2</em></span></h2>
						<div class="note current">
							<p><b>Not tagged.</b> Print a tag and stick it on, or type a spare tag's number.</p>
							<div class="note-act"><button class="btn-brass sm"><Printer size={15} strokeWidth={SW} /> Print {NEXT_TAG}</button><button class="btn-text">Won't tag this</button></div>
						</div>
						<div class="note" style="margin-top:8px">
							<p>Likely duplicate of <b>Bosch cordless drill</b> in Basement › Workbench</p>
							<div class="note-act"><button class="btn-line"><GitCompare size={15} strokeWidth={SW} /> Compare</button><button class="btn-text">Not a duplicate</button></div>
						</div>
						<button class="btn-text"><Undo2 size={15} strokeWidth={SW} /> Undo last dismissal</button>
					{/if}
				</div>
			</div>
		{/if}
	</section>
</div>

<style>
	.a { display: grid; grid-template-columns: 252px 1fr; height: 100%; min-height: 0; }

	/* sidebar */
	.side { display: flex; flex-direction: column; min-height: 0; padding: 16px 14px 14px; background: var(--raised); border-right: 1px solid var(--edge); }
	.brand { display: flex; align-items: center; gap: 10px; padding: 0 4px 14px; font-weight: 800; font-size: 15px; }
	.brand em { font-style: normal; font-weight: 500; color: var(--ink-2); }
	.mark { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 4px; background: var(--stock); border: 1px solid var(--edge); font-family: 'Courier Prime', monospace; font-size: 13px; }
	.add { width: 100%; margin-bottom: 8px; }
	.side nav { flex: 1; min-height: 0; display: flex; flex-direction: column; }
	.grp { margin: 18px 0 6px; border-bottom: 3px solid var(--tab); }
	.gt { display: inline-block; height: 24px; margin-bottom: -3px; padding: 4px 10px 0; background: var(--tab); color: var(--tab-ink); border-radius: 6px 6px 0 0; font-size: 12px; font-weight: 800; }
	.nav, .nav-home { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 40px; padding: 0 10px; border-radius: 4px; color: var(--ink-2); font-weight: 600; font-size: 14px; }
	.nav-home { margin-top: 6px; color: var(--ink); }
	.nav:hover, .nav-home:hover { background: color-mix(in oklab, var(--ink) 6%, transparent); }
	.nav.on, .nav-home.on { background: var(--brass-wash); color: var(--ink); }
	.nl { flex: 1; }
	.nc { font-size: 12px; font-weight: 700; color: var(--ink-2); }
	.nc.typed { font-weight: 400; }
	.late-n { font-size: 12px; font-weight: 700; color: var(--late); }
	.side-foot { padding-top: 10px; border-top: 1px solid var(--edge); }
	.printer { display: flex; align-items: center; gap: 6px; padding: 4px 10px 8px; font-size: 12px; color: var(--ink-2); }
	.pdot { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); }

	/* main */
	.main { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
	.top { display: flex; align-items: center; gap: 24px; padding: 14px 24px; border-bottom: 1px solid var(--edge); }
	.top h1 { margin: 0; min-width: 160px; font-size: 23px; font-weight: 800; letter-spacing: -0.01em; }
	.top-search { flex: 1; max-width: 560px; min-height: 44px; }

	.home { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 32px; padding: 8px 28px 72px; align-items: start; }
	.resume { display: flex; align-items: center; gap: 12px; margin-top: 10px; padding: 10px 14px; border-radius: 4px; }
	.r-t { font-weight: 700; font-size: 14px; }

	.e-right { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
	.entry { padding-left: 8px; padding-right: 8px; margin: 0 -8px; width: calc(100% + 16px); border-radius: 2px; }
	.entry.sel { background: var(--brass-wash); }

	/* search: list | card */
	.split { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(380px, 460px) 1fr; }
	.listpane { display: flex; flex-direction: column; min-height: 0; padding: 14px 18px 0 24px; border-right: 1px solid var(--edge); }
	.filters { display: flex; flex-wrap: wrap; gap: 8px; }
	.listscroll { flex: 1; min-height: 0; margin-bottom: 64px; }
	.detailpane { min-height: 0; padding: 14px 28px 72px; }
	.detail { display: flex; flex-direction: column; gap: 14px; max-width: 620px; }
	.detail :global(h2.sec) { margin-bottom: -6px; }
	.d-top { display: flex; align-items: center; justify-content: space-between; min-height: 32px; }
	.d-hint { font-size: 13px; color: var(--ink-2); }

	/* item page: card | two-column form */
	.itempage { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(380px, 520px) minmax(0, 1fr); gap: 32px; padding: 20px 28px 72px; align-items: start; }
	.ip-left { display: flex; flex-direction: column; gap: 14px; }
	.ip-left :global(h2.sec) { margin-bottom: -6px; }
	.ip-right :global(h2.sec:first-child) { margin-top: 0; }
	.form { display: grid; grid-template-columns: 1fr 1fr; column-gap: 28px; padding: 4px 16px 8px; border-radius: 4px; }
	.fl { display: grid; grid-template-columns: 120px 1fr; align-items: center; min-height: 46px; border-bottom: 1px solid var(--ruled); }
	.fl.wide { grid-column: 1 / -1; }
	.fl-l { font-size: 13px; color: var(--ink-2); }
	.fl-v { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 40px; color: var(--ink-3); }
	.fl-v b { font-size: 15px; color: var(--ink); }
	.fl-v :global(svg) { opacity: 0; }
	.fl-v:hover :global(svg) { opacity: 1; }
	.fl-add { justify-self: start; min-height: 32px; padding: 0 10px; border: 1.5px dashed var(--ink-3); border-radius: 6px; font-size: 13px; font-weight: 600; color: var(--ink-2); }
	.fl-edit { display: flex; align-items: center; gap: 8px; padding: 6px 0; }
	.fl-edit .input { flex: 1; min-width: 0; outline: 2px solid var(--brass-ink); outline-offset: -1px; }
	.drop { display: flex; flex-wrap: wrap; gap: 10px; align-items: stretch; }
	.drop-zone { flex: 1; min-width: 220px; display: flex; align-items: center; justify-content: center; gap: 8px; border: 1.5px dashed var(--ink-3); border-radius: 4px; color: var(--ink-2); font-size: 14px; }

	/* cleanup: kinds | list | fix */
	.three { flex: 1; min-height: 0; display: grid; grid-template-columns: 240px minmax(340px, 400px) 1fr; }
	.kinds, .klist, .kfix { min-height: 0; padding: 14px 20px 72px; }
	.kinds, .klist { border-right: 1px solid var(--edge); }
	.k-lead { margin: 4px 0 10px; font-size: 14px; color: var(--ink-2); }
	.k-lead b { color: var(--ink); }
	.one { width: 100%; justify-content: center; }
	.krow { display: flex; align-items: center; justify-content: space-between; width: calc(100% + 24px); min-height: 44px; margin: 0 -12px; padding: 0 12px; font-weight: 600; font-size: 14px; }
	.krow + .krow { border-top: 1px solid var(--ruled); }
	.krow :global(svg) { color: var(--ink-3); }
	.dismissed { margin-top: 10px; }
	.room-h { display: flex; align-items: center; gap: 8px; margin: 14px 0 6px; font-size: 14px; }
	.room-h:first-of-type { margin-top: 0; }
	.rc { font-size: 12px; color: var(--ink-2); }
	.grow { flex: 1; }
	.grp-row { padding: 8px 0 4px; font-size: 12px; font-weight: 600; color: var(--ink-2); border-bottom: 1px solid var(--ruled); }
	.why { font-size: 13px; color: var(--ink-2); }
	.kfix { display: flex; flex-direction: column; gap: 12px; }
	.kfix :global(h2.sec) { margin-bottom: -4px; }
	.compare { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
	.cmp { display: flex; flex-direction: column; gap: 10px; }
	.cmp .icard { align-items: stretch; gap: 8px; }
	.cmp-main { display: flex; align-items: center; gap: 12px; }
	.cmp-lines { display: block; }
	.cmp-lines .ln { grid-template-columns: 96px 1fr; }
	.cmp .e-name { -webkit-line-clamp: 3; line-clamp: 3; }
	.cmp-foot { display: flex; align-items: center; gap: 16px; }
	.cmp-foot .btn-text { white-space: nowrap; }
	.fixcard { align-items: stretch; gap: 8px; }
	.note.current { border-style: solid; border-color: var(--brass-ink); border-width: 1.5px; }
</style>
