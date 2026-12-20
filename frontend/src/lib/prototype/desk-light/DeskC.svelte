<script lang="ts">
	/**
	 * PROTOTYPE (branch prototype/desk-light, throwaway): desk variant C, "Accession register".
	 * The desk is the library's accession register: a compact sidebar, a top bar with the search field,
	 * every list a ruled register table on card stock (call number first, checkbox column for bulk work),
	 * and the open record in an inspector on the right. Keyboard: j / k move the open row, x checks it.
	 */
	import {
		Plus, Search, Printer, ListChecks, Handshake, Archive, MapPin, MessageSquare, Settings, House,
		Check, Images, GitCompare, Camera, ChevronRight, Truck, Trash2, Tag, X, Undo2
	} from 'lucide-svelte';
	import {
		dp, ITEMS, item, isAuto, NAV, NEXT_TAG, SEARCH, KINDS, NOT_TAGGED, DUP_PAIR,
		type DeskScreen, type Item, type ItemState
	} from './state.svelte';

	let { screen }: { screen: DeskScreen } = $props();
	const SW = 2;

	// local data the register needs beyond state.svelte.ts
	const LOANS: Record<string, { who: string; since: string; due: string }> = {
		drill: { who: 'Jonas', since: '12 Nov', due: '1 Dec' },
		tent: { who: 'Mara', since: '14 Dec', due: '4 Jan' },
		router: { who: 'Jonas', since: '1 Dec', due: '2 Jan' }
	};
	const PURCHASED: Record<string, string> = { drill: 'Hornbach', phones: 'MediaMarkt', pot: 'Galeria' };
	const RECENT = [...ITEMS].sort((a, b) => order(b.added) - order(a.added)).slice(0, 8);
	function order(d: string) {
		const [day, mon] = d.split(' ');
		const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(mon);
		return m * 40 + Number(day);
	}

	const stateOf = (it: Item): ItemState => (it.id === 'drill' ? dp.itemState : it.state);
	function rowStamp(it: Item): null | { cls: string; text: string } {
		const s = stateOf(it);
		if (s === 'overdue') return { cls: '', text: 'Overdue' };
		if (s === 'lent') return { cls: 'due', text: `Due ${LOANS[it.id]?.due ?? '1 Dec'}` };
		if (s === 'gone') return { cls: 'gone', text: 'Withdrawn' };
		return null;
	}

	// selection for bulk actions (two rows pre-checked so the bar shows)
	let checked = $state<string[]>(['wrench', 'hammer']);
	const toggle = (id: string) => (checked = checked.includes(id) ? checked.filter((x) => x !== id) : [...checked, id]);

	// cleanup: open row in the middle register
	let cleanupOpen = $state('drill2');

	const activeNav = $derived(
		screen === 'cleanup' ? 'cleanup' : screen === 'search' || screen === 'item' ? 'search' : 'home'
	);
	const titles: Record<DeskScreen, { title: string; crumbs: string[] }> = {
		home: { title: 'Home', crumbs: ['Homebox'] },
		search: { title: 'Search', crumbs: ['Find', 'Search'] },
		item: { title: 'Bosch cordless drill', crumbs: ['Find', 'Search', '“tools”'] },
		cleanup: { title: 'Cleanup', crumbs: ['Check', 'Cleanup'] }
	};
	const NAV_ICON: Record<string, typeof Printer> = {
		print: Printer, cleanup: ListChecks, lent: Handshake, gone: Archive, search: Search, locations: MapPin, chat: MessageSquare
	};

	const results = SEARCH.results.map(item);
	function onKey(e: KeyboardEvent) {
		if (screen !== 'search') return;
		if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return;
		const i = SEARCH.results.indexOf(dp.openId);
		if (e.key === 'j') dp.openId = SEARCH.results[Math.min(i + 1, SEARCH.results.length - 1)];
		if (e.key === 'k') dp.openId = SEARCH.results[Math.max(i - 1, 0)];
		if (e.key === 'x') toggle(dp.openId);
	}

	// item page ledger
	const drill = item('drill');
	let ledger = $state([
		{ key: 'manufacturer', label: 'Manufacturer', value: 'Bosch' },
		{ key: 'model', label: 'Model', value: 'GSR 18V-55' },
		{ key: 'purchased', label: 'Purchased from', value: 'Hornbach' },
		{ key: 'date', label: 'Purchase date', value: '3 Mar 2024' },
		{ key: 'qty', label: 'Quantity', value: '1' },
		{ key: 'warranty', label: 'Warranty until', value: '3 Mar 2027' },
		{ key: 'desc', label: 'Description', value: '18 V, two batteries, charger in the case' },
		{ key: 'location', label: 'Location', value: 'Basement › Workbench' }
	]);
	let draft = $state('');
	function startEdit(key: string, value: string) {
		dp.editing = key;
		draft = value;
	}
	function save(row: { value: string }) {
		row.value = draft;
		dp.editing = null;
	}

	// cleanup middle registers per kind
	const WALK: Record<string, { room: string; items: string[] }[]> = {
		notTagged: NOT_TAGGED,
		noPhoto: [{ room: 'Garage', items: ['hammer'] }, { room: 'Kitchen', items: ['bulbs'] }, { room: 'Office', items: ['hdmi'] }],
		catchAll: [{ room: 'Garage', items: ['hammer'] }, { room: 'Kitchen', items: ['bulbs'] }]
	};
	const PROBLEMS: Record<string, { kind: string; text: string; fix: string; dismiss: string }[]> = {
		drill2: [
			{ kind: 'Likely duplicate', text: 'Same maker and a similar name as Bosch cordless drill (001-044).', fix: 'Compare', dismiss: 'Not duplicates' },
			{ kind: 'Not tagged', text: 'It has the automatic number 999-031. Print a tag and stick it on.', fix: 'Print tag 001-312', dismiss: "Won't tag this" }
		],
		hammer: [
			{ kind: 'Not tagged', text: 'It has the automatic number 999-052. Print a tag and stick it on.', fix: 'Print tag 001-312', dismiss: "Won't tag this" },
			{ kind: 'No photo', text: 'Add a photo; the AI then suggests a better name and fields.', fix: 'Add photo', dismiss: 'No photo on purpose' },
			{ kind: 'In a catch-all', text: 'Garage › Unsorted is marked as a catch-all. Give it a real home.', fix: 'Move…', dismiss: 'Fine where it is' }
		],
		bulbs: [
			{ kind: 'Vague name', text: '“Bulbs” is one generic word.', fix: 'Rename', dismiss: 'Name is fine' },
			{ kind: 'Not tagged', text: 'It has the automatic number 999-060.', fix: 'Print tag 001-312', dismiss: "Won't tag this" }
		],
		hdmi: [{ kind: 'Not tagged', text: 'It has the automatic number 999-014.', fix: 'Print tag 001-312', dismiss: "Won't tag this" }]
	};
	const curKind = $derived(KINDS.find((k) => k.key === dp.kind) ?? KINDS[0]);
	const isWalk = $derived(curKind.group === 'walk');
</script>

<svelte:window onkeydown={onKey} />

{#snippet photo(it: Item, size: number)}
	{@const Icon = it.icon}
	<span class="photo" style="width:{size}px;height:{size}px;--h:{it.hue}"><Icon size={Math.round(size * 0.5)} strokeWidth={1.6} /></span>
{/snippet}

{#snippet status(it: Item)}
	{@const s = rowStamp(it)}
	{#if s}<span class="mini-stamp rs {s.cls}">{s.text}</span>{:else}<span class="muted">In place</span>{/if}
{/snippet}

{#snippet register(list: Item[], opts: { check?: boolean; open?: string; onopen?: (id: string) => void })}
	<table class="reg">
		<thead>
			<tr>
				{#if opts.check}<th class="cb"><input type="checkbox" aria-label="Select all" checked={list.every((x) => checked.includes(x.id))} onchange={() => (checked = list.every((x) => checked.includes(x.id)) ? [] : list.map((x) => x.id))} /></th>{/if}
				<th class="c-no">Call no.</th><th>Name</th><th class="c-loc">Location</th><th class="c-tags">Tags</th><th class="c-st">Status</th><th class="c-add">Added</th>
			</tr>
		</thead>
		<tbody>
			{#each list as it (it.id)}
				<tr class:sel={checked.includes(it.id) && opts.check} class:open={opts.open === it.id} onclick={() => opts.onopen?.(it.id)}>
					{#if opts.check}<td class="cb"><input type="checkbox" aria-label="Select {it.name}" checked={checked.includes(it.id)} onclick={(e) => e.stopPropagation()} onchange={() => toggle(it.id)} /></td>{/if}
					<td class="c-no"><span class="callno" class:auto={isAuto(it.tag)}>{it.tag}</span></td>
					<td class="c-name" title={it.name}><span class="nmwrap"><span class="typed nm" class:struck={stateOf(it) === 'gone'}>{it.name}</span>{#if it.qty}<span class="qty">{it.qty} pcs</span>{/if}</span></td>
					<td class="c-loc">{it.path.join(' › ')}</td>
					<td class="c-tags"><span class="tags">{#if it.tags[0]}<em>{it.tags[0]}</em>{/if}{#if it.tags.length > 1}<span class="muted">+{it.tags.length - 1}</span>{/if}</span></td>
					<td class="c-st">{@render status(it)}</td>
					<td class="c-add">{it.added}</td>
				</tr>
			{/each}
		</tbody>
	</table>
{/snippet}

{#snippet selbar()}
	{#if checked.length}
		<div class="selbar">
			<b>{checked.length} selected</b>
			<button class="btn-line sm"><Truck size={14} strokeWidth={SW} /> Move</button>
			<button class="btn-line sm"><Handshake size={14} strokeWidth={SW} /> Lend</button>
			<button class="btn-line sm"><Archive size={14} strokeWidth={SW} /> Gone</button>
			<button class="btn-line sm"><Tag size={14} strokeWidth={SW} /> Add tag</button>
			<button class="btn-line sm"><Printer size={14} strokeWidth={SW} /> Print tags</button>
			<span class="grow"></span>
			<button class="del"><Trash2 size={14} strokeWidth={SW} /> Delete</button>
			<button class="icon-btn sm" aria-label="Clear selection" onclick={() => (checked = [])}><X size={16} strokeWidth={SW} /></button>
		</div>
	{/if}
{/snippet}

{#snippet card(it: Item, opts: { compact?: boolean } = {})}
	{@const s = stateOf(it)}
	<article class="bigcard stock" class:withdrawn={s === 'gone'} class:compact={opts.compact}>
		<div class="bc-head"><span class="callno lg" class:auto={isAuto(it.tag)}>{it.tag}</span><span class="bc-kind">{isAuto(it.tag) ? (opts.compact ? 'not tagged' : 'automatic · not tagged') : opts.compact ? it.tags[0] : it.tags.join(' · ')}</span></div>
		<div class="bc-main">
			<div>
				<h2 class="name" class:sm={opts.compact}>{it.name}</h2>
				<div class="path">{#each it.path as p, i (p)}{#if i}<ChevronRight size={13} />{/if}<a href="#loc">{p}</a>{/each}</div>
			</div>
			{@render photo(it, opts.compact ? 52 : 72)}
		</div>
		<div class="lines">
			<div class="ln"><span>Manufacturer</span>{#if it.manufacturer}<b>{it.manufacturer}</b>{:else}<b class="empty">empty</b>{/if}</div>
			{#if !opts.compact}
				<div class="ln"><span>Model</span>{#if it.model}<b>{it.model}</b>{:else}<b class="empty">empty</b>{/if}</div>
				{#if PURCHASED[it.id]}<div class="ln"><span>Purchased from</span><b>{PURCHASED[it.id]}</b></div>{/if}
			{:else}
				<div class="ln"><span>Added</span><b>{it.added}</b></div>
			{/if}
		</div>
		{#if !opts.compact}
			<div class="strip">{@render photo(it, 36)}<button class="add-photo" aria-label="Add photo"><Camera size={16} strokeWidth={SW} /></button></div>
		{/if}
		<span class="rod" aria-hidden="true"></span>
		{#if !opts.compact}
			{#if s === 'lent'}<span class="stamp due">Due {LOANS[it.id]?.due ?? '1 Dec'} 2026</span>{/if}
			{#if s === 'overdue'}<span class="stamp late">Overdue · 19 days</span>{/if}
			{#if s === 'gone'}<span class="stamp gone">Withdrawn · sold</span>{/if}
		{/if}
	</article>
{/snippet}

{#snippet slipFor(it: Item)}
	{@const s = stateOf(it)}
	{@const loan = LOANS[it.id]}
	{#if s === 'lent' || s === 'overdue'}
		<div class="slip {s}">
			<p>With <b>{loan?.who ?? 'Jonas'}</b> since {loan?.since ?? '12 Nov'} · due back {loan?.due ?? '1 Dec'}{#if s === 'overdue'}<span class="late-t"> · 19 days overdue</span>{/if}</p>
			<button class="btn-brass md">Returned</button>
		</div>
	{:else if s === 'gone'}
		<div class="slip gone">
			<p>Sold, 19 Dec 2026</p>
			<button class="btn-brass md">Not gone after all</button>
		</div>
	{/if}
{/snippet}

{#snippet inspector(it: Item)}
	{@const s = stateOf(it)}
	<aside class="insp scroll">
		<div class="insp-top"><span class="lbl">Open record</span><button class="btn-text" onclick={() => (dp.screen = 'item')}>Open item page <ChevronRight size={14} strokeWidth={SW} /></button></div>
		{@render card(it)}
		<div class="chips gap">
			<button class="chip">Move</button>
			{#if s !== 'lent' && s !== 'overdue'}<button class="chip">Lend…</button>{/if}
			{#if s !== 'gone'}<button class="chip">Gone…</button>{/if}
			<button class="chip faint"><Images size={15} strokeWidth={SW} /> Fill empty fields from photos</button>
		</div>
		<div class="gap">{@render slipFor(it)}</div>
		{#if (it.id === 'drill' || it.id === 'drill2') && s !== 'gone'}
			<h2 class="sec"><span class="t">Needs a look<em>1</em></span></h2>
			<div class="note">
				<p>Likely duplicate of <b>{it.id === 'drill' ? 'Cordless drill 18V' : 'Bosch cordless drill'}</b> in {it.id === 'drill' ? 'Garage › Toolbox' : 'Basement › Workbench'}</p>
				<div class="note-act">
					<button class="btn-line"><GitCompare size={15} strokeWidth={SW} /> Compare</button>
					<button class="btn-text">Not a duplicate</button>
				</div>
			</div>
		{/if}
		<h2 class="sec"><span class="t">Details</span></h2>
		<div class="drawer stock">
			{#if isAuto(it.tag)}
				<div class="kv"><span>Asset tag</span><span class="muted">automatic, not tagged</span><button class="btn-text">Print tag</button></div>
			{:else}
				<div class="kv"><span>Asset tag</span><b>{it.tag}</b><button class="btn-text">Reprint</button></div>
			{/if}
			<div class="kv"><span>Tags</span><span class="tags">{#each it.tags as t (t)}<em>{t}</em>{/each}</span></div>
			<div class="kv"><span>Added</span><b>{it.added} 2026</b></div>
		</div>
	</aside>
{/snippet}

<div class="regdesk">
	<!-- sidebar -->
	<nav class="side">
		<button class="btn-brass md add"><Plus size={18} strokeWidth={2.75} /> Add item</button>
		<button class="nav-row" class:on={activeNav === 'home'} onclick={() => (dp.screen = 'home')}><House size={17} strokeWidth={SW} /><span>Home</span></button>
		{#each NAV as g (g.group)}
			<div class="grp">{g.group}</div>
			{#each g.entries as e (e.key)}
				{@const Icon = NAV_ICON[e.key]}
				<button
					class="nav-row"
					class:on={activeNav === e.key}
					onclick={() => { if (e.key === 'cleanup' || e.key === 'search') dp.screen = e.key; }}
				>
					<Icon size={17} strokeWidth={SW} /><span>{e.label}</span>
					{#if e.count}
						<span class="n">
							{#if e.key === 'print'}<span class="typed">{e.count.replace('next ', '')}</span>{:else}{e.count}{/if}{#if e.late}<span class="dotsep">·</span><span class="late-n">{e.late}</span>{/if}
						</span>
					{/if}
				</button>
			{/each}
		{/each}
		<span class="grow"></span>
		<div class="printer"><Printer size={15} strokeWidth={SW} /><span>M110 · next <span class="typed">{NEXT_TAG}</span></span></div>
		<button class="nav-row"><Settings size={17} strokeWidth={SW} /><span>Settings</span></button>
	</nav>

	<!-- content -->
	<section class="content">
		<header class="top">
			<div class="ttl">
				<div class="crumbs">{#each titles[screen].crumbs as c, i (c)}{#if i}<ChevronRight size={12} strokeWidth={SW} />{/if}<span>{c}</span>{/each}</div>
				<h1 class:typed-title={screen === 'item'}>{titles[screen].title}</h1>
			</div>
			<label class="search wide">
				<Search size={18} strokeWidth={SW} />
				{#if screen === 'search'}<span><b>tools</b></span>{:else}<span>Search the register: name, call number, barcode, place</span>{/if}
				<kbd>/</kbd>
			</label>
		</header>

		{#if screen === 'home'}
			<div class="home scroll">
				<div class="h-left">
					<h2 class="sec"><span class="t">Needs attention</span></h2>
					<div class="pair">
						<button class="icard stock" onclick={() => (dp.screen = 'cleanup')}>
							<span class="c-title">Cleanup</span>
							<span class="num">12</span>
							<span class="c-sub">to fix · Basement 5 · Office 4 · Garage 2 · Kitchen 1</span>
						</button>
						<button class="icard stock">
							<span class="c-title">Loans<span class="mini-stamp">Overdue</span></span>
							<span class="num late">1 <small>of 3</small></span>
							<span class="c-sub">overdue · Drill · Jonas · 19 days</span>
						</button>
					</div>
					<div class="note draft">
						<p>Draft from 18:40: <b class="typed">Garden hose 25 m</b>, 2 photos, Garage › Wall rack</p>
						<div class="note-act"><button class="btn-line">Resume draft</button><button class="btn-text">Discard</button></div>
					</div>

					<h2 class="sec"><span class="t">Shortcuts</span></h2>
					<div class="dividers one">
						<button class="divider"><span class="tab"><Printer size={14} strokeWidth={SW} /> Print</span><span class="d-body stock">Print spare tags <em>next {NEXT_TAG} · rows of 2</em></span></button>
					</div>

					<h2 class="sec"><span class="t">Recent places</span></h2>
					<div class="places">
						{#each [['Basement', 'Shelf B'], ['Office', 'Cable box'], ['Garage', 'Wall rack'], ['Kitchen', 'Junk drawer']] as p (p.join())}
							<button class="place-tab stock"><span>{p[0]}</span><b>{p[1]}</b></button>
						{/each}
					</div>
				</div>
				<div class="h-right">
					<h2 class="sec"><span class="t">Recently added<em>8</em></span><span class="gw">Bulbs — Bosch cordless drill</span></h2>
					<div class="tablewrap stock">
						{@render register(RECENT, { onopen: (id) => { dp.openId = id; dp.screen = 'search'; } })}
					</div>
					<div class="foot"><button class="btn-text">Show the whole register <ChevronRight size={14} strokeWidth={SW} /></button></div>
				</div>
			</div>
		{:else if screen === 'search'}
			<div class="split">
				<div class="list-pane">
					<div class="filters">
						<span class="lbl">Filters</span>
						<button class="chip on"><Tag size={14} strokeWidth={SW} /> Tags: Tools <X size={14} strokeWidth={SW} /></button>
						<span class="seg">
							<button class="on">Any status</button><button>Lent out</button><button>Gone</button>
						</span>
						<button class="chip"><MapPin size={14} strokeWidth={SW} /> Location: anywhere</button>
						<span class="grow"></span>
						<span class="lbl">{results.length} records</span>
					</div>
					{@render selbar()}
					<div class="tablewrap stock scroll fill">
						{@render register(results, { check: true, open: dp.openId, onopen: (id) => (dp.openId = id) })}
						<div class="keys"><span class="k">j</span> <span class="k">k</span> move · <span class="k">x</span> check · <span class="k">Enter</span> open item page · <span class="k">/</span> search</div>
					</div>
				</div>
				{@render inspector(item(dp.openId))}
			</div>
		{:else if screen === 'item'}
			{@const s = dp.itemState}
			<div class="itempage scroll">
				<div class="ip-main">
					<article class="bigcard stock ledger-card" class:withdrawn={s === 'gone'}>
						<div class="bc-head"><span class="callno lg">{drill.tag}</span><span class="bc-kind">Accession · added 3 Mar 2024 · Tools · Power tools</span></div>
						<div class="bc-main">
							<div>
								<h2 class="name">{drill.name}</h2>
								<div class="path"><a href="#loc">Home</a><ChevronRight size={13} /><a href="#loc">Basement</a><ChevronRight size={13} /><a href="#loc">Workbench</a></div>
							</div>
							{@render photo(drill, 96)}
						</div>
						<div class="ledger">
							{#each ledger as row (row.key)}
								<div class="lg-row" class:wide={row.key === 'desc'}>
									<span class="lg-l">{row.label}</span>
									{#if dp.editing === row.key}
										<span class="lg-edit">
											<!-- svelte-ignore a11y_autofocus -->
											<input class="input" bind:value={draft} autofocus onkeydown={(e) => { if (e.key === 'Enter') save(row); if (e.key === 'Escape') dp.editing = null; }} />
											<button class="btn-brass sm" onclick={() => save(row)}>Save</button>
											<button class="btn-text" onclick={() => (dp.editing = null)}>Cancel</button>
										</span>
									{:else}
										<button class="lg-v typed" title="Click to edit" onclick={() => startEdit(row.key, row.value)}>{row.value}</button>
									{/if}
								</div>
							{/each}
						</div>
						<div class="adds lg-adds"><button>+ Serial</button><button>+ Price</button><button>+ Barcode</button><button>+ Notes</button><button>+ Custom field</button></div>
						<div class="strip">{@render photo(drill, 44)}{@render photo(item('wrench'), 44)}<button class="add-photo lg" aria-label="Add photo"><Camera size={18} strokeWidth={SW} /></button></div>
						<span class="rod" aria-hidden="true"></span>
						{#if s === 'lent'}<span class="stamp due">Due 1 Dec 2026</span>{/if}
						{#if s === 'overdue'}<span class="stamp late">Overdue · 19 days</span>{/if}
						{#if s === 'gone'}<span class="stamp gone">Withdrawn · sold</span>{/if}
					</article>
					<div class="chips gap">
						<button class="chip">Move</button>
						{#if s !== 'lent' && s !== 'overdue'}<button class="chip">Lend…</button>{/if}
						{#if s !== 'gone'}<button class="chip">Gone…</button>{/if}
						<button class="chip faint"><Images size={15} strokeWidth={SW} /> Fill empty fields from photos</button>
					</div>
					<div class="gap">{@render slipFor(drill)}</div>
					{#if s !== 'gone'}
						<h2 class="sec"><span class="t">Needs a look<em>1</em></span></h2>
						<div class="note">
							<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
							<div class="note-act"><button class="btn-line"><GitCompare size={15} strokeWidth={SW} /> Compare</button><button class="btn-text">Not a duplicate</button></div>
						</div>
					{/if}
					<div class="isolated"><button class="danger">Delete item</button></div>
				</div>
				<aside class="ip-side">
					<h2 class="sec"><span class="t">Record</span></h2>
					<div class="drawer stock">
						<div class="kv"><span>Asset tag</span><b>{drill.tag}</b><button class="btn-text">Reprint</button></div>
						<div class="kv"><span>Tags</span><span class="tags"><em>Tools</em><em>Power tools</em></span><button class="btn-text">Edit</button></div>
						<div class="kv"><span>Added</span><b>3 Mar 2024</b></div>
						<div class="kv"><span>Changed</span><b>12 Nov 2026</b></div>
					</div>
					<p class="hint">Click any typed value on the card to change it. <span class="k">Enter</span> saves, <span class="k">Esc</span> cancels.</p>
				</aside>
			</div>
		{:else}
			<div class="three">
				<div class="kinds scroll">
					<p class="lead">12 things to look at. Nothing here blocks anything.</p>
					<button class="btn-line one">Go through them one at a time</button>
					{#each [['walk', 'Walk a room'], ['desk', 'At the desk']] as [g, label] (g)}
						<div class="grp">{label}</div>
						{#each KINDS.filter((k) => k.group === g) as k (k.key)}
							<button class="kind" class:on={dp.kind === k.key} onclick={() => (dp.kind = k.key)}>
								<span>{k.label}</span>
								{#if k.count}<span class="n">{k.count}</span>{:else}<span class="n ok-n"><Check size={15} strokeWidth={SW} /></span>{/if}
							</button>
						{/each}
					{/each}
					<button class="btn-text dismissed">Show 2 dismissed</button>
				</div>

				<div class="kind-list">
					<div class="kl-head">
						<h2 class="kl-title">{curKind.label}<span class="n">{curKind.count}</span></h2>
						{#if curKind.count}<button class="btn-line sm">All {curKind.count} one at a time</button>{/if}
					</div>
					<div class="tablewrap stock scroll fill">
						{#if isWalk}
							<table class="reg">
								<thead><tr><th class="cb"></th><th class="c-no">Call no.</th><th>Name</th><th class="c-loc">Location</th><th class="c-add">Added</th></tr></thead>
								<tbody>
									{#each WALK[curKind.key] ?? [] as grp (grp.room)}
										<tr class="room"><td colspan="5"><span class="room-n">{grp.room}</span><span class="muted">{grp.items.length}</span><span class="grow"></span><button class="btn-text">Select all</button><button class="btn-text">1 by 1</button></td></tr>
										{#each grp.items.map(item) as it (it.id)}
											<tr class:open={cleanupOpen === it.id} onclick={() => (cleanupOpen = it.id)}>
												<td class="cb"><input type="checkbox" aria-label="Select {it.name}" onclick={(e) => e.stopPropagation()} /></td>
												<td class="c-no"><span class="callno" class:auto={isAuto(it.tag)}>{it.tag}</span></td>
												<td class="c-name"><span class="typed nm">{it.name}</span></td>
												<td class="c-loc">{it.path.join(' › ')}</td>
												<td class="c-add">{it.added}</td>
											</tr>
										{/each}
									{/each}
								</tbody>
							</table>
						{:else if curKind.key === 'duplicate'}
							<table class="reg">
								<thead><tr><th class="c-no">Call no.</th><th>Name</th><th class="c-loc">Location</th><th class="c-match">Matched on</th></tr></thead>
								<tbody>
									<tr class="room"><td colspan="4"><span class="room-n">Pair 1</span><span class="muted">same maker, similar name</span></td></tr>
									{#each DUP_PAIR.map(item) as it (it.id)}
										<tr class="open">
											<td class="c-no"><span class="callno" class:auto={isAuto(it.tag)}>{it.tag}</span></td>
											<td class="c-name"><span class="typed nm">{it.name}</span></td>
											<td class="c-loc">{it.path.join(' › ')}</td>
											<td class="c-match c-loc">Bosch · “drill”</td>
										</tr>
									{/each}
								</tbody>
							</table>
						{:else if curKind.key === 'vague'}
							<table class="reg">
								<thead><tr><th class="c-no">Call no.</th><th>Name</th><th class="c-loc">Why</th></tr></thead>
								<tbody><tr class="open"><td class="c-no"><span class="callno auto">999-060</span></td><td class="c-name"><span class="typed nm">Bulbs</span></td><td class="c-loc">one generic word</td></tr></tbody>
							</table>
						{:else if curKind.key === 'tags'}
							<table class="reg">
								<thead><tr><th>Tags</th><th>Items</th><th>Suggestion</th></tr></thead>
								<tbody><tr class="open"><td><span class="tags"><em>Tools</em><em>tools</em><em>Tool</em></span></td><td class="c-loc">31 · 4 · 1</td><td class="c-loc">Merge into “Tools”</td></tr></tbody>
							</table>
						{:else}
							<p class="empty-k"><Check size={18} strokeWidth={SW} /> Nothing to look at here.</p>
						{/if}
					</div>
				</div>

				<aside class="fix scroll">
					{#if curKind.key === 'duplicate'}
						<div class="fix-head"><span class="lbl">Likely duplicate · compare</span><button class="icon-btn sm" aria-label="Close"><X size={18} strokeWidth={SW} /></button></div>
						<p class="blurb">Compare and keep one, or say they are different. The one you don't keep is deleted after its photos and fields are moved over.</p>
						<div class="cmp">
							{#each DUP_PAIR.map(item) as it (it.id)}
								<div class="cmp-col">
									{@render card(it, { compact: true })}
									<button class="btn-line keep">Keep this one</button>
								</div>
							{/each}
						</div>
						<div class="cmp-act"><button class="btn-text">Not duplicates</button></div>
					{:else if isWalk || curKind.key === 'vague'}
						{@const it = item(curKind.key === 'vague' ? 'bulbs' : (WALK[curKind.key]?.flatMap((g) => g.items).includes(cleanupOpen) ? cleanupOpen : (WALK[curKind.key]?.[0].items[0] ?? 'hammer')))}
						<div class="fix-head"><span class="lbl">The fix</span><button class="icon-btn sm" aria-label="Close"><X size={18} strokeWidth={SW} /></button></div>
						{@render card(it, { compact: true })}
						<h2 class="sec"><span class="t">Needs a look<em>{(PROBLEMS[it.id] ?? []).length}</em></span></h2>
						{#each PROBLEMS[it.id] ?? [] as p, i (p.kind)}
							<div class="note prob" class:cur={p.kind.startsWith(curKind.label.split(' ')[0]) || (i === 0 && curKind.key === 'vague')}>
								<p><b>{p.kind}.</b> {p.text}</p>
								<div class="note-act">
									{#if p.fix.startsWith('Print')}<button class="btn-brass sm"><Printer size={15} strokeWidth={SW} /> {p.fix}</button>
									{:else if p.fix === 'Compare'}<button class="btn-line"><GitCompare size={15} strokeWidth={SW} /> Compare</button>
									{:else}<button class="btn-line">{p.fix}</button>{/if}
									<button class="btn-text">{p.dismiss}</button>
								</div>
							</div>
						{/each}
					{:else if curKind.key === 'tags'}
						<div class="fix-head"><span class="lbl">Merge tags</span></div>
						<p class="blurb">Pick the survivor. Every item on the others moves to it, then the others are deleted. No undo.</p>
						<div class="drawer stock">
							{#each [['Tools', 31], ['tools', 4], ['Tool', 1]] as [t, n], i (t)}
								<label class="merge-row"><input type="radio" name="surv" checked={i === 0} /><span class="tags"><em>{t}</em></span><span class="muted">{n} items</span></label>
							{/each}
						</div>
						<div class="cmp-act"><button class="btn-brass md">Merge into “Tools”</button><button class="btn-text">Leave it</button></div>
					{:else}
						<p class="empty-k"><Undo2 size={16} strokeWidth={SW} /> Pick a kind with something in it.</p>
					{/if}
				</aside>
			</div>
		{/if}
	</section>
</div>

<style>
	.regdesk { display: grid; grid-template-columns: 216px 1fr; height: 100%; min-height: 0; }

	/* sidebar */
	.side { display: flex; flex-direction: column; gap: 1px; min-height: 0; padding: 14px 10px 60px; border-right: 1px solid var(--edge); overflow-y: auto; }
	.add { width: 100%; margin-bottom: 12px; }
	.grp { margin: 14px 8px 4px; padding-bottom: 3px; border-bottom: 1px solid var(--edge); font-size: 12px; font-weight: 700; letter-spacing: 0.02em; color: var(--ink-3); }
	.nav-row { display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 0 8px; border-radius: 4px; color: var(--ink-2); font-size: 14px; font-weight: 600; }
	.nav-row span:not(.n):not(.late-n):not(.typed) { flex: 1; }
	.nav-row:hover { background: var(--raised); color: var(--ink); }
	.nav-row.on { color: var(--ink); background: var(--brass-wash); font-weight: 700; }
	.nav-row .n { font-size: 12px; font-weight: 600; color: var(--ink-3); white-space: nowrap; }
	.late-n { color: var(--late); font-weight: 700; }
	.grow { flex: 1; }
	.printer { display: flex; align-items: center; gap: 8px; padding: 8px; margin-bottom: 2px; border-top: 1px solid var(--edge); font-size: 12px; color: var(--ink-3); }

	/* content and top bar */
	.content { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
	.top { display: flex; align-items: center; gap: 24px; padding: 12px 22px; border-bottom: 1px solid var(--edge); }
	.ttl { min-width: 240px; }
	.crumbs { display: flex; align-items: center; gap: 4px; font-size: 12px; color: var(--ink-3); }
	.top h1 { margin: 2px 0 0; font-size: 23px; font-weight: 800; letter-spacing: -0.01em; line-height: 1.1; }
	.top h1.typed-title { font-family: 'Courier Prime', monospace; font-weight: 700; letter-spacing: 0; }
	.search.wide { flex: 1; max-width: 720px; min-height: 44px; }

	/* the register table */
	.tablewrap { border-radius: 4px; overflow: hidden; }
	.tablewrap.fill { flex: 1; min-height: 0; overflow-y: auto; padding-bottom: 8px; }
	.reg { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 13.5px; }
	.reg td, .reg th { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.c-tags { width: 15%; }
	.c-loc { width: 21%; }
	.c-match { width: 120px; }
	.nmwrap { display: flex; align-items: center; min-width: 0; }
	.nmwrap .nm { overflow: hidden; text-overflow: ellipsis; }
	.nmwrap .qty { flex-shrink: 0; }
	.dotsep { margin: 0 4px; }
	.k { display: inline-block; padding: 0 6px; border: 1px solid var(--ink-3); border-radius: 3px; color: var(--ink-2); font-size: 12px; line-height: 18px; }
	.reg thead th { position: sticky; top: 0; z-index: 1; height: 34px; padding: 0 10px; background: var(--stock); border-bottom: 1.5px solid var(--redrule); text-align: left; font-size: 12.5px; font-weight: 700; color: var(--ink-2); white-space: nowrap; }
	.reg td { height: 40px; padding: 0 10px; border-bottom: 1px solid var(--ruled); color: var(--ink-2); vertical-align: middle; }
	.reg tbody tr { cursor: pointer; }
	.reg tbody tr:hover td { background: var(--raised); }
	.reg tr.open td { background: var(--raised); }
	.reg tr.open td { box-shadow: inset 0 1px 0 var(--ink-3), inset 0 -1px 0 var(--ink-3); }
	.reg tr.sel td { background: var(--brass-wash); }
	.cb { width: 34px; padding-right: 0 !important; }
	.cb input, .merge-row input { width: 16px; height: 16px; accent-color: var(--brass); cursor: pointer; }
	.cb input { appearance: none; display: inline-grid; place-items: center; margin: 0; border: 1.5px solid var(--ink-3); border-radius: 3px; background: var(--stock); vertical-align: middle; }
	.cb input:checked { border-color: var(--brass); background: var(--brass); }
	.cb input:checked::after { content: ''; width: 4px; height: 8px; margin-top: -2px; border: solid var(--on-brass); border-width: 0 2px 2px 0; transform: rotate(45deg); }
	.c-no { width: 86px; }
	.c-name { color: var(--ink) !important; }
	.nm { font-weight: 700; font-size: 15px; }
	.nm.struck { text-decoration: line-through; text-decoration-color: var(--gone); color: var(--ink-2); }
	.c-loc { white-space: nowrap; }
	.c-tags .tags { flex-wrap: nowrap; overflow: hidden; }
	.c-tags .tags em { font-size: 12px; padding: 0 7px; white-space: nowrap; }
	.c-st { width: 118px; }
	.c-add { width: 70px; white-space: nowrap; }
	.rs { display: inline-block; transform: rotate(-3deg); }
	.muted { color: var(--ink-3); font-size: 12.5px; }
	.room td { height: 38px; background: var(--raised); cursor: default; }
	.room td { display: table-cell; }
	.room td > * { vertical-align: middle; }
	.room-n { margin-right: 8px; font-weight: 800; color: var(--ink); font-size: 14px; }
	.room .btn-text { min-height: 30px; margin-left: 14px; float: right; }
	.keys { padding: 12px 12px 4px; font-size: 12px; color: var(--ink-3); }

	.selbar { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; padding: 8px 10px; border: 2px solid var(--brass); border-radius: 6px; background: var(--brass-wash); }
	.selbar b { margin-right: 6px; font-size: 14px; }
	.del { display: inline-flex; align-items: center; gap: 5px; min-height: 34px; padding: 0 8px; color: var(--late); font-weight: 700; font-size: 13px; }
	.icon-btn.sm { min-width: 34px; min-height: 34px; margin: 0; }

	/* home */
	.home { flex: 1; display: grid; grid-template-columns: minmax(380px, 440px) 1fr; gap: 28px; align-content: start; padding: 10px 22px 72px; }
	.draft { margin-top: 10px; }
	.draft p { font-size: 14px; }
	.dividers.one { grid-template-columns: 1fr; }
	.foot { margin-top: 4px; }

	/* search split */
	.split { flex: 1; display: grid; grid-template-columns: 1fr 390px; min-height: 0; }
	.list-pane { display: flex; flex-direction: column; min-width: 0; min-height: 0; padding: 14px 18px 60px 22px; }
	.filters { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
	.lbl { font-size: 12.5px; font-weight: 600; color: var(--ink-3); }
	.seg { display: inline-flex; border: 1px solid var(--edge); border-radius: 6px; overflow: hidden; background: var(--raised); }
	.seg button { min-height: 34px; padding: 0 12px; font-size: 13px; font-weight: 600; color: var(--ink-2); }
	.seg button + button { border-left: 1px solid var(--edge); }
	.seg button.on { color: var(--brass-ink); box-shadow: inset 0 -2px 0 var(--brass); }
	.insp { min-height: 0; padding: 14px 20px 72px 18px; border-left: 1px solid var(--edge); }
	.insp-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
	.gap { margin-top: 14px; }

	/* item page */
	.itempage { flex: 1; display: grid; grid-template-columns: minmax(0, 860px) 320px; gap: 28px; align-content: start; padding: 18px 22px 80px; }
	.ledger-card { padding: 14px 20px 34px; }
	.ledger { display: grid; grid-template-columns: 1fr 1fr; column-gap: 28px; margin-top: 16px; }
	.lg-row { display: grid; grid-template-columns: 128px 1fr; align-items: center; min-height: 40px; border-bottom: 1px solid var(--ruled); }
	.lg-row.wide { grid-column: span 2; }
	.lg-l { font-size: 13px; color: var(--ink-2); }
	.lg-v { min-height: 36px; padding: 0 6px; margin-left: -6px; border-radius: 3px; font-weight: 700; font-size: 15px; color: var(--ink); text-align: left; }
	.lg-v:hover { background: var(--raised); box-shadow: inset 0 -1.5px 0 var(--brass-ink); }
	.lg-edit { display: flex; align-items: center; gap: 8px; padding: 4px 0; }
	.lg-edit .input { flex: 1; min-width: 0; min-height: 36px; border-color: var(--brass-ink); }
	.lg-adds { margin-top: 14px; }
	.add-photo.lg { width: 44px; height: 44px; }
	.ip-side .sec:first-child { margin-top: 4px; }
	.hint { margin: 12px 2px; font-size: 12.5px; color: var(--ink-3); line-height: 1.7; }

	/* cleanup three panes */
	.three { flex: 1; display: grid; grid-template-columns: 236px 1fr 400px; min-height: 0; }
	.kinds { min-height: 0; padding: 14px 12px 72px 16px; border-right: 1px solid var(--edge); }
	.lead { margin: 0 4px 10px; font-size: 13.5px; color: var(--ink-2); }
	.one { width: 100%; justify-content: center; white-space: nowrap; font-size: 13px; padding: 0 8px; }
	.kinds .grp { margin-left: 4px; }
	.kind { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 38px; padding: 0 8px; border-radius: 4px; font-size: 14px; font-weight: 600; color: var(--ink-2); }
	.kind:hover { background: var(--raised); color: var(--ink); }
	.kind.on { background: var(--brass-wash); color: var(--ink); }
	.kind .n, .kl-title .n { font-weight: 800; color: var(--ink); font-size: 13px; }
	.ok-n { display: inline-flex; color: var(--ink-3) !important; }
	.dismissed { margin: 14px 4px 0; }
	.kind-list { display: flex; flex-direction: column; min-width: 0; min-height: 0; padding: 14px 18px 60px; }
	.kl-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
	.kl-title { display: flex; align-items: baseline; gap: 10px; margin: 0; font-size: 18px; font-weight: 800; }
	.empty-k { display: flex; align-items: center; gap: 8px; margin: 0; padding: 18px 14px; color: var(--ink-2); }
	.fix { min-height: 0; padding: 14px 18px 72px; border-left: 1px solid var(--edge); }
	.fix-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
	.blurb { margin: 0 0 14px; font-size: 14px; color: var(--ink-2); }
	.cmp { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.cmp-col { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
	.cmp-col :global(.bigcard) { flex: 1; padding: 10px 12px 24px; }
	.cmp-col :global(.bc-main) { flex-direction: column-reverse; gap: 8px; }
	.cmp-col :global(.ln) { grid-template-columns: 1fr; gap: 0; padding: 4px 0; }
	.keep { justify-content: center; }
	.cmp-act { display: flex; align-items: center; gap: 14px; margin-top: 14px; }
	.prob { margin-bottom: 8px; }
	.prob p { font-size: 14px; }
	.prob.cur { border-style: solid; border-color: var(--brass-ink); border-width: 1.5px; }
	.merge-row { display: flex; align-items: center; gap: 12px; min-height: 44px; cursor: pointer; }
	.merge-row + .merge-row { border-top: 1px solid var(--ruled); }
	.merge-row .muted { margin-left: auto; }
</style>
