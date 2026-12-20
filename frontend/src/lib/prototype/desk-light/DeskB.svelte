<script lang="ts">
	/**
	 * PROTOTYPE (branch prototype/desk-light, throwaway): desk variant B, "Binder & pulled card".
	 * The sidebar is a binder: each nav entry is a guide-card tab on the edge of a dark column, and the
	 * open one joins the content sheet. The content is one card-stock sheet. Details never get a fixed
	 * pane: the index card is pulled out over the right part of the list (scrim, ×), so the list stays
	 * in view on the left. Cleanup kinds are guide tabs across the top of the sheet, not a column.
	 */
	import {
		Plus, House, Printer, ListChecks, HandHelping, Archive, Search, MapPinned, MessageSquare,
		Settings, X, ChevronRight, ChevronLeft, Images, Camera, GitCompare, Check, ArrowRight, Tag
	} from 'lucide-svelte';
	import type { Component } from 'svelte';
	import {
		dp, ITEMS, item, isAuto, NAV, NEXT_TAG, SEARCH, KINDS, NOT_TAGGED, DUP_PAIR,
		type DeskScreen, type Item, type ItemState
	} from './state.svelte';

	let { screen }: { screen: DeskScreen } = $props();
	const SW = 2;

	const NAV_ICON: Record<string, Component> = {
		print: Printer as unknown as Component,
		cleanup: ListChecks as unknown as Component,
		lent: HandHelping as unknown as Component,
		gone: Archive as unknown as Component,
		search: Search as unknown as Component,
		locations: MapPinned as unknown as Component,
		chat: MessageSquare as unknown as Component
	};
	const active = $derived(screen === 'item' ? 'search' : screen);
	function go(key: string) {
		if (key === 'home' || key === 'search' || key === 'cleanup') dp.screen = key;
		else if (key === 'lent' || key === 'gone') dp.screen = 'search';
	}

	/* loans and disposals, local to this variant */
	const LOAN: Record<string, { who: string; since: string; due: string }> = {
		drill: { who: 'Jonas', since: '12 Nov', due: '1 Dec 2026' },
		tent: { who: 'Mara', since: '2 Dec', due: '4 Jan 2027' },
		router: { who: 'Jonas', since: '20 Dec', due: '2 Jan 2027' }
	};
	const stateOf = (it: Item): ItemState => (it.id === 'drill' ? dp.itemState : it.state);
	function stampOf(it: Item): null | { cls: string; text: string } {
		const s = stateOf(it);
		if (s === 'overdue') return { cls: 'late', text: 'Overdue · 19 days' };
		if (s === 'lent') return { cls: 'due', text: `Due ${(LOAN[it.id] ?? LOAN.drill).due}` };
		if (s === 'gone') return { cls: 'gone', text: 'Withdrawn · sold' };
		return null;
	}

	/* the open card in search */
	const open = $derived(dp.openId ? item(dp.openId) : null);

	/* item page: the fields typed onto the card */
	type Field = { key: string; label: string; value?: string };
	let fields = $state<Field[]>([
		{ key: 'manufacturer', label: 'Manufacturer', value: 'Bosch' },
		{ key: 'model', label: 'Model', value: 'GSR 18V-55' },
		{ key: 'purchased', label: 'Purchased from', value: 'Hornbach' },
		{ key: 'quantity', label: 'Quantity', value: '1' },
		{ key: 'location', label: 'Location', value: 'Basement › Workbench' },
		{ key: 'added', label: 'Added', value: '3 Mar 2026' },
		{ key: 'serial', label: 'Serial' },
		{ key: 'price', label: 'Price' },
		{ key: 'barcode', label: 'Barcode' },
		{ key: 'warranty', label: 'Warranty' },
		{ key: 'notes', label: 'Notes' }
	]);
	let draft = $state('');
	function edit(f: Field) {
		dp.editing = f.key;
		draft = f.value ?? '';
	}
	function save(f: Field) {
		f.value = draft.trim() || undefined;
		dp.editing = null;
	}

	/* cleanup */
	let pulled = $state<null | string>('dup'); // 'dup' = the compare card, else an item id
	const WALK: Record<string, { room: string; items: string[] }[]> = {
		notTagged: NOT_TAGGED,
		noPhoto: [
			{ room: 'Garage', items: ['hammer'] },
			{ room: 'Kitchen', items: ['bulbs'] },
			{ room: 'Office', items: ['router'] }
		],
		catchAll: [
			{ room: 'Garage', items: ['hammer'] },
			{ room: 'Kitchen', items: ['bulbs'] }
		]
	};
	const FIX: Record<string, { blurb: string; act: string; dismiss: string }> = {
		notTagged: { blurb: 'Print a tag (or scan a spare one) and stick it on.', act: `Print tag ${NEXT_TAG}`, dismiss: "Won't tag this" },
		noPhoto: { blurb: 'Add a photo; the AI then suggests a better name and fields.', act: 'Add a photo', dismiss: 'No photo on purpose' },
		catchAll: { blurb: 'Give it a real home.', act: 'Move…', dismiss: 'Fine where it is' },
		vague: { blurb: 'Rename, or fix it from a photo.', act: 'Rename', dismiss: 'Name is fine' }
	};
	const kind = $derived(KINDS.find((k) => k.key === dp.kind) ?? KINDS[0]);
	function pickKind(key: string) {
		dp.kind = key;
		pulled = key === 'duplicate' ? 'dup' : null;
	}
	const total = KINDS.reduce((n, k) => n + k.count, 0);
	const recent = ['hdmi', 'tent', 'phones', 'drill2', 'bulbs'].map(item);
</script>

{#snippet photo(it: Item, size: number)}
	{@const Icon = it.icon}
	<span class="photo" style="width:{size}px;height:{size}px;--h:{it.hue}"><Icon size={Math.round(size * 0.5)} strokeWidth={1.6} /></span>
{/snippet}

{#snippet status(it: Item)}
	{@const s = stateOf(it)}
	{#if s === 'overdue'}<span class="mini-stamp">Overdue</span>
	{:else if s === 'lent'}<span class="mini-stamp due">Lent</span>
	{:else if s === 'gone'}<span class="mini-stamp gone">Gone</span>{/if}
{/snippet}

{#snippet row(it: Item, sub: string, onclick: () => void, selected = false)}
	<button class="row" class:sel={selected} {onclick}>
		<span class="callno" class:auto={isAuto(it.tag)}>{it.tag}</span>
		{@render photo(it, 42)}
		<span class="e-text">
			<span class="e-name" class:struck={stateOf(it) === 'gone'}>{it.name}{#if it.qty}<span class="qty">{it.qty} pcs</span>{/if}</span>
			<span class="e-sub">{sub}</span>
		</span>
		<span class="r-tags tags">{#each it.tags as t (t)}<em>{t}</em>{/each}</span>
		<span class="r-st">{@render status(it)}</span>
	</button>
{/snippet}

{#snippet card(it: Item, compact = false)}
	{@const s = stampOf(it)}
	<article class="bigcard stock" class:withdrawn={stateOf(it) === 'gone'} class:compact>
		<div class="bc-head"><span class="callno lg" class:auto={isAuto(it.tag)}>{it.tag}</span><span class="bc-kind">{it.tags.join(' · ') || 'No tags'}</span></div>
		<div class="bc-main">
			<div>
				<h2 class="name">{it.name}</h2>
				<div class="path">
					<a href="#loc">Home</a>{#each it.path as p (p)}<ChevronRight size={13} /><a href="#loc">{p}</a>{/each}
				</div>
			</div>
			{@render photo(it, compact ? 64 : 84)}
		</div>
		<div class="lines">
			<div class="ln"><span>Manufacturer</span>{#if it.manufacturer}<b>{it.manufacturer}</b>{:else}<b class="empty">not set</b>{/if}</div>
			<div class="ln"><span>Model</span>{#if it.model}<b>{it.model}</b>{:else}<b class="empty">not set</b>{/if}</div>
			<div class="ln"><span>Added</span><b>{it.added}</b></div>
		</div>
		<div class="strip">{@render photo(it, 36)}<button class="add-photo" aria-label="Add photo"><Camera size={16} strokeWidth={SW} /></button></div>
		<span class="rod" aria-hidden="true"></span>
		{#if s}<span class="stamp {s.cls}">{s.text}</span>{/if}
	</article>
{/snippet}

{#snippet slipFor(it: Item)}
	{@const s = stateOf(it)}
	{@const loan = LOAN[it.id] ?? LOAN.drill}
	{#if s === 'lent' || s === 'overdue'}
		<div class="slip {s}">
			<p>With <b>{loan.who}</b> since {loan.since} · due back {loan.due}{#if s === 'overdue'}<span class="late-t"> · 19 days overdue</span>{/if}</p>
			<button class="btn-brass md">Returned</button>
		</div>
	{:else if s === 'gone'}
		<div class="slip gone">
			<p>Sold, 19 Dec 2026</p>
			<button class="btn-brass md">Not gone after all</button>
		</div>
	{/if}
{/snippet}

{#snippet actions(it: Item)}
	{@const s = stateOf(it)}
	<div class="chips">
		<button class="chip">Move</button>
		{#if s !== 'lent' && s !== 'overdue'}<button class="chip">Lend…</button>{/if}
		{#if s !== 'gone'}<button class="chip">Gone…</button>{/if}
		<button class="chip faint"><Images size={15} strokeWidth={SW} /> Fill empty fields from photos</button>
	</div>
{/snippet}

<div class="b">
	<!-- the binder: guide-card tabs on the edge of a dark column -->
	<nav class="binder scroll" aria-label="Main">
		<button class="btn-brass add"><Plus size={18} strokeWidth={2.75} /> Add item</button>
		<div class="tabset">
			<button class="gtab" class:on={active === 'home'} class:stock={active === 'home'} onclick={() => go('home')}>
				<House size={17} strokeWidth={SW} /><span class="gl">Home</span>
			</button>
		</div>
		{#each NAV as g (g.group)}
			<div class="group">{g.group}</div>
			<div class="tabset">
				{#each g.entries as e (e.key)}
					{@const Icon = NAV_ICON[e.key]}
					<button class="gtab" class:on={active === e.key} class:stock={active === e.key} onclick={() => go(e.key)}>
						<Icon size={17} strokeWidth={SW} />
						<span class="gl">{e.label}</span>
						{#if e.key === 'cleanup'}<b class="gbadge">{e.count}</b>
						{:else if e.key === 'print'}<span class="gc typed">{NEXT_TAG}</span>
						{:else if e.late}<span class="gc">{e.count} · <span class="late-t">{e.late}</span></span>
						{:else if e.count}<span class="gc">{e.count}</span>{/if}
					</button>
				{/each}
			</div>
		{/each}
		<div class="foot">
			<button class="gtab plain"><Settings size={17} strokeWidth={SW} /><span class="gl">Settings</span></button>
			<p class="printer"><Printer size={14} strokeWidth={SW} /> M110 · next <span class="typed">{NEXT_TAG}</span></p>
		</div>
	</nav>

	<!-- the sheet -->
	<section class="sheet stock">
		<header class="top">
			{#if screen === 'item'}
				<button class="btn-text back" onclick={() => (dp.screen = 'search')}><ChevronLeft size={18} strokeWidth={SW} /> Search</button>
			{/if}
			<h1>{screen === 'home' ? 'Home' : screen === 'search' ? 'Search' : screen === 'item' ? 'Item' : 'Cleanup'}</h1>
			<label class="search">
				<Search size={18} strokeWidth={SW} />
				{#if screen === 'search'}<span><b>{SEARCH.query}</b></span>{:else}<span>Search the catalogue</span>{/if}
				<kbd>/</kbd>
			</label>
		</header>

		{#if screen === 'home'}
			<div class="body scroll">
				<div class="home">
					<div class="col">
						<h2 class="sec"><span class="t">Needs attention</span></h2>
						<div class="pair">
							<button class="icard stock" onclick={() => go('cleanup')}>
								<span class="c-title">Cleanup</span>
								<span class="num">12</span>
								<span class="c-sub">to fix · Basement 5 · Office 4 · 3 more</span>
							</button>
							<button class="icard stock" onclick={() => go('lent')}>
								<span class="c-title">Loans<span class="mini-stamp">Overdue</span></span>
								<span class="num late">1 <small>of 3</small></span>
								<span class="c-sub">overdue · Drill · Jonas · 19 days</span>
							</button>
						</div>

						<h2 class="sec"><span class="t">Shortcuts</span></h2>
						<div class="dividers">
							<button class="divider"><span class="tab"><Printer size={14} strokeWidth={SW} /> Print</span><span class="d-body stock">Print tags <em>next {NEXT_TAG}</em></span></button>
							<button class="divider"><span class="tab"><Plus size={14} strokeWidth={SW} /> Add</span><span class="d-body stock">Add an item <em>drop photos here</em></span></button>
							<button class="divider"><span class="tab"><MapPinned size={14} strokeWidth={SW} /> Places</span><span class="d-body stock">Locations <em>38 places</em></span></button>
						</div>

						<h2 class="sec"><span class="t">Recent places</span></h2>
						<div class="places">
							{#each [['Basement', 'Shelf B'], ['Office', 'Cable box'], ['Garage', 'Wall rack'], ['Kitchen', 'Junk drawer']] as p (p.join())}
								<button class="place-tab stock"><span>{p[0]}</span><b>{p[1]}</b></button>
							{/each}
						</div>
					</div>
					<div class="col">
						<h2 class="sec"><span class="t">Recently added</span><span class="gw">Bulbs — Noise-cancelling headphones</span></h2>
						<div class="drawer stock">
							{#each recent as it (it.id)}
								<button class="entry" onclick={() => { dp.openId = it.id; dp.screen = 'search'; }}>
									{@render photo(it, 42)}
									<span class="e-text">
										<span class="e-name">{it.name}{#if it.qty}<span class="qty">{it.qty} pcs</span>{/if}</span>
										<span class="e-sub">{it.path.join(' › ')} · added {it.added}</span>
									</span>
									<span class="callno" class:auto={isAuto(it.tag)}>{it.tag}</span>
								</button>
							{/each}
						</div>
					</div>
				</div>
			</div>
		{:else if screen === 'search'}
			<div class="filters">
				<span class="chip on"><Tag size={14} strokeWidth={SW} /> Tag: Tools <button aria-label="Remove filter"><X size={14} strokeWidth={SW} /></button></span>
				<button class="chip">Lent out</button>
				<button class="chip">Gone</button>
				<button class="chip faint"><Plus size={14} strokeWidth={SW} /> Filter</button>
				<span class="found">{SEARCH.results.length} entries · <span class="typed">Claw hammer — Socket wrench set</span></span>
			</div>
			<div class="results">
				<div class="list scroll">
					<div class="drawer stock">
						{#each SEARCH.results.map(item) as it (it.id)}
							{@render row(it, it.path.join(' › '), () => (dp.openId = it.id), dp.openId === it.id)}
						{/each}
					</div>
				</div>
				{#if open}
					<button class="scrim" aria-label="Put the card back" onclick={() => (dp.openId = '')}></button>
					{#key open.id}
						<aside class="pull scroll" aria-label="Pulled card">
							<div class="pull-top"><span>Pulled from the drawer</span><button class="btn-text" onclick={() => (dp.openId = '')}>Put back <X size={16} strokeWidth={SW} /></button></div>
							{@render card(open)}
							{@render actions(open)}
							{@render slipFor(open)}
							<div class="pull-foot">
								<button class="btn-line" onclick={() => (dp.screen = 'item')}>Open the whole card <ArrowRight size={15} strokeWidth={SW} /></button>
								<span class="hint">Esc puts it back</span>
							</div>
						</aside>
					{/key}
				{/if}
			</div>
		{:else if screen === 'item'}
			{@const it = item('drill')}
			{@const st = stateOf(it)}
			{@const s = stampOf(it)}
			<div class="body scroll">
				<div class="read">
					{@render actions(it)}
					<article class="bigcard stock full" class:withdrawn={st === 'gone'}>
						<div class="bc-head"><span class="callno lg">{it.tag}</span><span class="bc-kind">Tools · Power tools</span></div>
						<div class="bc-main">
							<div>
								<h2 class="name">{it.name}</h2>
								<div class="path"><a href="#loc">Home</a><ChevronRight size={13} /><a href="#loc">Basement</a><ChevronRight size={13} /><a href="#loc">Workbench</a></div>
							</div>
							{@render photo(it, 96)}
						</div>
						<div class="form">
							{#each fields.filter((f) => f.value || dp.editing === f.key) as f (f.key)}
								{#if dp.editing === f.key}
									<div class="ln editing">
										<span>{f.label}</span>
										<!-- svelte-ignore a11y_autofocus -->
										<input class="input" bind:value={draft} autofocus onkeydown={(e) => { if (e.key === 'Enter') save(f); if (e.key === 'Escape') dp.editing = null; }} />
										<span class="ed-act">
											<button class="btn-brass sm" onclick={() => save(f)}>Save</button>
											<button class="btn-text" onclick={() => (dp.editing = null)}>Cancel</button>
										</span>
									</div>
								{:else}
									<button class="ln" onclick={() => edit(f)} title="Click to edit"><span>{f.label}</span><b>{f.value}</b></button>
								{/if}
							{/each}
							<div class="ln wide"><span>Tags</span><span class="tags"><em>Tools</em><em>Power tools</em><button class="add-tag">+ Tag</button></span></div>
							<div class="ln wide"><span>Asset tag</span><b>{it.tag}</b><button class="btn-text reprint">Reprint</button></div>
						</div>
						<div class="adds">
							{#each fields.filter((f) => !f.value && dp.editing !== f.key) as f (f.key)}
								<button onclick={() => edit(f)}>+ {f.label}</button>
							{/each}
						</div>
						<div class="strip">{@render photo(it, 44)}{@render photo(item('wrench'), 44)}<button class="add-photo big" aria-label="Add photo"><Camera size={18} strokeWidth={SW} /></button></div>
						<span class="rod" aria-hidden="true"></span>
						{#if s}<span class="stamp {s.cls}">{s.text}</span>{/if}
					</article>

					{@render slipFor(it)}

					{#if st !== 'gone'}
						<h2 class="sec"><span class="t">Needs a look<em>1</em></span></h2>
						<div class="note">
							<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
							<div class="note-act">
								<button class="btn-line" onclick={() => { dp.kind = 'duplicate'; pulled = 'dup'; dp.screen = 'cleanup'; }}><GitCompare size={15} strokeWidth={SW} /> Compare</button>
								<button class="btn-text">Not a duplicate</button>
							</div>
						</div>
					{/if}
					<div class="isolated"><button class="danger">Delete item</button></div>
				</div>
			</div>
		{:else}
			<div class="kinds">
				<p class="lead">{total} things to look at. Nothing here blocks anything.</p>
				<div class="kgroups">
					{#each [['walk', 'Walk a room'], ['desk', 'At the desk']] as [grp, label] (grp)}
						<div class="kgroup">
							<span class="klabel">{label}</span>
							<div class="ktabs">
								{#each KINDS.filter((k) => k.group === grp) as k (k.key)}
									<button class="ktab" class:on={dp.kind === k.key} class:zero={k.count === 0} onclick={() => pickKind(k.key)}>
										{k.label}
										{#if k.count}<em>{k.count}</em>{:else}<Check size={14} strokeWidth={2.5} />{/if}
									</button>
								{/each}
							</div>
						</div>
					{/each}
				</div>
			</div>
			<div class="results">
				<div class="list scroll">
					{#if kind.count === 0}
						<p class="nothing"><Check size={18} strokeWidth={SW} /> Nothing to look at in {kind.label.toLowerCase()}.</p>
					{:else if kind.key === 'duplicate'}
						<h2 class="sec"><span class="t">Pairs<em>1</em></span><button class="btn-text">All 1 one at a time</button></h2>
						<div class="drawer stock">
							<button class="pair-row" class:sel={pulled === 'dup'} onclick={() => (pulled = 'dup')}>
								{@render photo(item(DUP_PAIR[0]), 42)}
								<span class="e-text"><span class="e-name">{item(DUP_PAIR[0]).name}</span><span class="e-sub">{item(DUP_PAIR[0]).path.join(' › ')}</span></span>
								<GitCompare size={18} strokeWidth={SW} />
								{@render photo(item(DUP_PAIR[1]), 42)}
								<span class="e-text"><span class="e-name">{item(DUP_PAIR[1]).name}</span><span class="e-sub">{item(DUP_PAIR[1]).path.join(' › ')}</span></span>
								<span class="why">same maker, similar name</span>
							</button>
						</div>
					{:else if WALK[kind.key]}
						{#each WALK[kind.key] as g (g.room)}
							<h2 class="sec">
								<span class="t">{g.room}<em>{g.items.length}</em></span>
								<span class="room-act"><button class="btn-text">Select all</button><button class="btn-text">1 by 1</button></span>
							</h2>
							<div class="drawer stock">
								{#each g.items.map(item) as it (it.id)}
									{@render row(it, it.path.join(' › '), () => (pulled = it.id), pulled === it.id)}
								{/each}
							</div>
						{/each}
					{:else}
						<h2 class="sec"><span class="t">{kind.label}<em>{kind.count}</em></span></h2>
						<div class="drawer stock">
							{#if kind.key === 'vague'}
								{@render row(item('bulbs'), 'one-word name · Kitchen › Junk drawer', () => (pulled = 'bulbs'), pulled === 'bulbs')}
							{:else}
								<div class="merge-row"><span class="tags"><em>Cable</em><em>Cables</em></span><span class="why">near-duplicate tags · 2 and 7 items</span><button class="btn-line sm">Merge…</button></div>
							{/if}
						</div>
					{/if}
				</div>

				{#if pulled}
					<button class="scrim" aria-label="Put the card back" onclick={() => (pulled = null)}></button>
					{#key pulled}
						<aside class="pull scroll" class:wide={pulled === 'dup'} aria-label="The fix">
							<div class="pull-top"><span>Pulled from the drawer</span><button class="btn-text" onclick={() => (pulled = null)}>Put back <X size={16} strokeWidth={SW} /></button></div>
							{#if pulled === 'dup'}
								<h3 class="fix-h">Likely duplicates <span>Compare and keep one, or say they are different.</span></h3>
								<div class="compare">
									{#each DUP_PAIR as id (id)}
										<div class="cmp">
											{@render card(item(id), true)}
											<button class="btn-line keep"><Check size={15} strokeWidth={SW} /> Keep this one</button>
										</div>
									{/each}
								</div>
								<p class="fix-note">The one you don't keep is deleted after its photos and fields are copied over.</p>
								<button class="btn-text">Not duplicates</button>
							{:else}
								{@const it = item(pulled)}
								{@const fx = FIX[kind.key] ?? FIX.notTagged}
								{@render card(it)}
								<h2 class="sec"><span class="t">Needs a look<em>1</em></span></h2>
								<div class="note">
									<p><b>{kind.label}.</b> {fx.blurb}</p>
									<div class="note-act">
										<button class="btn-brass md">{fx.act}</button>
										<button class="btn-text">{fx.dismiss}</button>
									</div>
								</div>
							{/if}
						</aside>
					{/key}
				{/if}
			</div>
		{/if}
	</section>
</div>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') { dp.openId = ''; pulled = null; } }} />

<style>
	.b { display: grid; grid-template-columns: 236px 1fr; height: 100%; min-height: 0; background: var(--ground); }

	/* ---------- the binder ---------- */
	.binder { display: flex; flex-direction: column; min-height: 0; padding: 16px 0 64px 14px; position: relative; z-index: 2; }
	.add { margin: 0 14px 14px 0; min-height: 48px; }
	.group { margin: 16px 0 6px 10px; font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-3); }
	.tabset { display: flex; flex-direction: column; gap: 4px; }
	.gtab { position: relative; display: flex; align-items: center; gap: 10px; min-height: 42px; margin-left: 14px; padding: 0 12px 0 12px; background: var(--raised); border: 1px solid var(--edge); border-right: 0; border-radius: 7px 0 0 7px; color: var(--ink-2); font-size: 14px; font-weight: 700; }
	.gtab:hover { color: var(--ink); margin-left: 8px; }
	.gtab .gl { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.gtab .gc { font-size: 12px; font-weight: 600; color: var(--ink-3); white-space: nowrap; }
	.gtab .gc.typed { font-weight: 400; }
	.gtab .late-t { font-weight: 700; }
	/* the open guide card joins the sheet: same tone, no border between them */
	.gtab.on { margin-left: 0; margin-right: -1px; color: var(--ink); background: color-mix(in oklab, var(--stock) 50%, var(--raised)); border-right: 0; z-index: 3; }
	.gtab.on::after { content: ''; position: absolute; right: -2px; top: 0; bottom: 0; width: 3px; background: inherit; }
	.gtab.on :global(svg) { color: var(--brass-ink); }
	.gtab.plain { background: none; border-color: transparent; }
	.foot { margin-top: auto; padding-top: 18px; }
	.printer { display: flex; align-items: center; gap: 6px; margin: 6px 14px 0 26px; font-size: 12px; color: var(--ink-3); }

	/* ---------- the sheet ---------- */
	.sheet { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; margin: 10px 12px 10px 0; border-radius: 4px; background: color-mix(in oklab, var(--stock) 50%, var(--raised)); }
	.top { display: flex; align-items: center; gap: 18px; padding: 16px 28px 14px; border-bottom: 1px solid var(--edge); }
	.top h1 { margin: 0; font-size: 23px; font-weight: 800; letter-spacing: -0.01em; line-height: 1.1; min-width: 120px; }
	.top .search { flex: 0 1 460px; margin-left: auto; min-height: 44px; }
	.back { margin: 0 -6px 0 -8px; }
	.body { flex: 1; min-height: 0; padding: 18px 28px 80px; }

	/* home: two columns of cards on the sheet */
	.home { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 36px; max-width: 1320px; }
	.col { min-width: 0; }

	/* search: list stays on the left, the pulled card covers its right part */
	.filters { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 14px 28px 4px; }
	.filters .chip button { display: inline-grid; place-items: center; margin-right: -6px; min-width: 24px; min-height: 24px; }
	.found { margin-left: auto; font-size: 13px; color: var(--ink-2); }
	.found .typed { font-size: 12px; color: var(--ink-3); }
	.results { position: relative; flex: 1; min-height: 0; }
	.list { position: absolute; inset: 0; padding: 10px 28px 80px; }
	.row { display: grid; grid-template-columns: 74px 42px minmax(180px, 1fr) minmax(0, 220px) 96px; align-items: center; gap: 14px; width: 100%; padding: 10px 6px; margin: 0 -6px; text-align: left; border-radius: 3px; }
	.row + :global(.row) { border-top: 1px solid var(--ruled); }
	.row:hover { background: color-mix(in oklab, var(--brass) 7%, transparent); }
	.row.sel { background: var(--brass-wash); }
	.row .e-text { display: flex; flex-direction: column; }
	.row .r-tags { overflow: hidden; flex-wrap: nowrap; }
	.r-st { display: flex; justify-content: flex-end; }
	.struck { text-decoration: line-through; text-decoration-color: var(--gone); color: var(--ink-2); }
	.drawer { width: 100%; }

	.scrim { position: absolute; inset: 0; z-index: 3; background: var(--scrim); cursor: default; }
	.pull { position: absolute; top: 0; right: 0; bottom: 0; z-index: 4; display: flex; flex-direction: column; gap: 14px; width: min(580px, 54%); padding: 18px 28px 80px 22px; background: color-mix(in oklab, var(--stock) 50%, var(--raised)); border-left: 1px solid var(--edge); box-shadow: var(--sh-pop); animation: pull 520ms cubic-bezier(0.16, 1, 0.3, 1) both; }
	.pull.wide { width: min(820px, 68%); }
	.pull :global(.bigcard) { box-shadow: var(--sh-pop); flex-shrink: 0; }
	.pull-top { display: flex; align-items: center; justify-content: space-between; margin: -10px 0 -6px; font-size: 12px; font-weight: 600; color: var(--ink-3); }
	.gbadge { min-width: 22px; padding: 0 5px; border-radius: 3px; background: var(--ink); color: var(--stock); font-size: 12px; line-height: 18px; font-weight: 800; text-align: center; }
	.pull-foot { display: flex; align-items: center; gap: 14px; }
	.hint { font-size: 12px; color: var(--ink-3); }
	@keyframes pull { from { transform: translateX(105%); } }

	/* item: the whole card at reading width, the form typed onto it */
	.read { display: flex; flex-direction: column; gap: 16px; max-width: 780px; margin: 0 auto; }
	.read .sec { margin-bottom: 0; }
	.full { padding: 14px 22px 34px; }
	.form { display: grid; grid-template-columns: 1fr 1fr; column-gap: 28px; margin-top: 14px; }
	.form .ln { grid-template-columns: 116px 1fr; width: 100%; text-align: left; min-height: 38px; }
	.form button.ln:hover b { text-decoration: underline; text-decoration-color: var(--brass-ink); text-underline-offset: 4px; }
	.form .ln.wide { grid-column: 1 / -1; grid-template-columns: 116px 1fr auto; }
	.form .ln.editing { grid-column: 1 / -1; grid-template-columns: 116px 1fr auto; gap: 10px; padding: 6px 0; background: var(--brass-wash); margin: 0 -8px; padding-left: 8px; padding-right: 8px; }
	.ed-act { display: flex; align-items: center; gap: 12px; }
	.add-tag { font-size: 13px; font-weight: 600; padding: 0 8px; border: 1.5px dashed var(--ink-3); border-radius: 3px; color: var(--ink-2); }
	.reprint { min-height: 34px; }
	.full .adds { margin-top: 14px; }
	.add-photo.big { width: 44px; height: 44px; }

	/* cleanup: kinds as guide tabs across the top of the sheet */
	.kinds { padding: 12px 28px 0; }
	.lead { margin: 0 0 10px; color: var(--ink-2); font-size: 14px; }
	.kgroups { display: flex; flex-wrap: wrap; gap: 10px 28px; }
	.kgroup { display: flex; flex-direction: column; gap: 4px; }
	.klabel { font-size: 12px; font-weight: 700; color: var(--ink-3); letter-spacing: 0.06em; text-transform: uppercase; }
	.ktabs { display: flex; align-items: flex-end; gap: 4px; border-bottom: 3px solid var(--tab); }
	.ktab { display: inline-flex; align-items: center; gap: 7px; height: 36px; margin-bottom: -3px; padding: 0 12px; background: var(--raised); border: 1px solid var(--edge); border-bottom: 0; border-radius: 7px 7px 0 0; font-size: 14px; font-weight: 700; color: var(--ink-2); white-space: nowrap; }
	.ktab em { font-style: normal; font-size: 12px; font-weight: 800; padding: 0 5px; border-radius: 3px; background: var(--ink-2); color: var(--stock); }
	.ktab.zero { color: var(--ink-3); font-weight: 600; }
	.ktab.on { height: 40px; background: var(--tab); border-color: var(--tab); color: var(--tab-ink); }
	.ktab.on em { background: var(--tab-ink); color: var(--tab); }
	.nothing { display: flex; align-items: center; gap: 8px; margin: 18px 0; color: var(--ink-2); }
	.room-act { display: flex; gap: 14px; padding-bottom: 0; }
	.room-act :global(.btn-text) { min-height: 30px; }
	.pair-row { display: grid; grid-template-columns: 42px minmax(0, 1fr) 24px 42px minmax(0, 1fr) auto; align-items: center; gap: 12px; width: 100%; padding: 10px 6px; margin: 0 -6px; color: var(--ink); border-radius: 3px; }
	.pair-row.sel { background: var(--brass-wash); }
	.pair-row .e-text { display: flex; flex-direction: column; }
	.why { font-size: 13px; color: var(--ink-2); white-space: nowrap; }
	.merge-row { display: flex; align-items: center; gap: 14px; padding: 12px 0; }
	.merge-row .why { flex: 1; }
	.fix-h { display: flex; flex-direction: column; gap: 2px; margin: 0; font-size: 18px; font-weight: 800; }
	.fix-h span { font-size: 14px; font-weight: 400; color: var(--ink-2); }
	.compare { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
	.cmp { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
	.cmp :global(.name) { font-size: 19px; }
	.keep { align-self: flex-start; }
	.fix-note { margin: 0; font-size: 13px; color: var(--ink-2); }
	.compact { padding: 10px 14px 28px; }

	@media (prefers-reduced-motion: reduce) {
		.pull { animation: none; }
	}
</style>
