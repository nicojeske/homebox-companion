<script lang="ts">
	/**
	 * PROTOTYPE variant D, "Parts cabinet" (dark): a small-parts drawer cabinet. Cool steel frame, every room is a
	 * translucent drawer colour with a paper label slip in a window, and items carry their room's colour.
	 * Lime is reserved for an active task and nothing else. Scans slide the right drawer out.
	 */
	import {
		House, Search, ScanLine, ListChecks, Ellipsis, Bluetooth, Plus, ChevronLeft, ChevronRight,
		Printer, Layers, Truck, Undo2, Sparkles, Camera, Flashlight, X, Loader, GitCompare
	} from 'lucide-svelte';
	import { ps, ITEMS, item, NEXT_TAG, type Screen } from './state.svelte';
	import DataMatrix from './DataMatrix.svelte';

	let { screen }: { screen: Screen } = $props();
	const drill = item('drill');
	const st = $derived(ps.itemState);
	const lentish = $derived(st === 'lent' || st === 'overdue');
	const moved = $derived(ps.log.filter((r) => r.status === 'done' && r.note !== 'already here').length);
	const SW = 2;
	const ROOM: Record<string, string> = { Basement: '#4a8cf0', Office: '#2fb5a8', Garage: '#f08a3c', Kitchen: '#e96aa8', Home: '#8a94a0' };
	const rc = (room: string) => ROOM[room] ?? '#8a94a0';
</script>

{#snippet photo(it: (typeof ITEMS)[number], size: number)}
	{@const Icon = it.icon}
	<span class="photo" style="width:{size}px;height:{size}px;--h:{it.hue}"><Icon size={Math.round(size * 0.5)} strokeWidth={1.6} /></span>
{/snippet}

{#snippet room(path: string[])}
	<span class="room"><i style="--rc:{rc(path[0])}"></i>{path.join(' › ')}</span>
{/snippet}

{#snippet drawer(name: string, roomName: string, sub = '', big = false)}
	<span class="drawer" class:big style="--rc:{rc(roomName)}">
		<span class="slip"><b>{name}</b>{#if sub}<small>{sub}</small>{/if}</span>
		<span class="pull" aria-hidden="true"></span>
	</span>
{/snippet}

{#snippet header(title: string, back = false)}
	<header class="hdr">
		{#if back}<button class="icon-btn" aria-label="Back"><ChevronLeft size={24} strokeWidth={SW} /></button>{/if}
		<h1>{title}</h1>
		<span class="ble" title="BLE scanner connected"><Bluetooth size={18} strokeWidth={SW} /><i></i></span>
		{#if !back}<button class="btn-main sm"><Plus size={16} strokeWidth={2.75} /> Add</button>{/if}
	</header>
{/snippet}

{#snippet tabs(active: string)}
	<nav class="tabs">
		<button class:on={active === 'home'}><House size={22} strokeWidth={SW} /><span>Home</span></button>
		<button><Search size={22} strokeWidth={SW} /><span>Search</span></button>
		<button class="scan" aria-label="Scan"><span class="disc"><ScanLine size={28} strokeWidth={2.5} /></span></button>
		<button><span class="badge-wrap"><ListChecks size={22} strokeWidth={SW} /><b class="count">12</b></span><span>Cleanup</span></button>
		<button><span class="badge-wrap"><Ellipsis size={22} strokeWidth={SW} /><b class="dot"></b></span><span>More</span></button>
	</nav>
{/snippet}

{#snippet row(it: (typeof ITEMS)[number])}
	<div class="row">
		{@render photo(it, 44)}
		<div class="r-text">
			<div class="r-name">{it.name}{#if it.qty}<span class="qty">×{it.qty}</span>{/if}</div>
			{@render room(it.path)}
		</div>
		<span class="mono r-tag" class:auto={it.tag.startsWith('999')}>{it.tag}</span>
	</div>
{/snippet}

<div class="cab" class:task={screen === 'move'}>
	{#key ps.flashKey}{#if ps.flash}<div class="flash {ps.flash}"></div>{/if}{/key}

	{#if screen === 'home'}
		{@render header('Home')}
		<main>
			<label class="search"><Search size={18} strokeWidth={SW} /><span>Search everything</span><kbd>/</kbd></label>

			<h2>Needs attention</h2>
			<div class="pair">
				<button class="panel">
					<span class="num">12</span>
					<span class="p-title">to fix in Cleanup</span>
					<span class="bars" aria-label="Basement 5, Office 4, Garage 2, Kitchen 1">
						<i style="--rc:{rc('Basement')};flex:5"></i><i style="--rc:{rc('Office')};flex:4"></i><i style="--rc:{rc('Garage')};flex:2"></i><i style="--rc:{rc('Kitchen')};flex:1"></i>
					</span>
					<span class="p-sub">Basement 5 · Office 4 · 3 more</span>
				</button>
				<button class="panel late">
					<span class="num red">1 <small>of 3</small></span>
					<span class="p-title">loan overdue</span>
					<span class="p-sub">Drill · Jonas · 19 days</span>
				</button>
			</div>

			<h2>Shortcuts</h2>
			<div class="shortcuts">
				<button class="sc"><Truck size={22} strokeWidth={SW} /><span>Move things</span></button>
				<button class="sc"><Layers size={22} strokeWidth={SW} /><span>Scan a shelf</span></button>
				<button class="sc"><Printer size={22} strokeWidth={SW} /><span>Print tags</span><em class="mono">next {NEXT_TAG}</em></button>
			</div>

			<h2>Recent places</h2>
			<div class="cabinet">
				<button>{@render drawer('Shelf B', 'Basement', 'Basement')}</button>
				<button>{@render drawer('Cable box', 'Office', 'Office')}</button>
				<button>{@render drawer('Wall rack', 'Garage', 'Garage')}</button>
			</div>

			<h2>Recently added</h2>
			<div class="panel list">
				{@render row(item('hdmi'))}
				{@render row(item('tent'))}
				{@render row(item('phones'))}
			</div>
		</main>
		{@render tabs('home')}
	{:else if screen === 'item'}
		{@render header('Item', true)}
		<main>
			<div class="panel item-card" class:gone={st === 'gone'}>
				<div class="hero">{@render photo(drill, 120)}</div>
				<h2 class="name">{drill.name}</h2>
				<div class="path" style="--rc:{rc('Basement')}">
					<i class="sw"></i><a href="#loc">Home</a><ChevronRight size={13} /><a href="#loc">Basement</a><ChevronRight size={13} /><a href="#loc">Workbench</a>
				</div>
				{#if st !== 'home'}
					<span class="badge {st}">{st === 'gone' ? 'Gone · sold' : st === 'overdue' ? 'Lent out · 19 days overdue' : 'Lent out'}</span>
				{/if}
				<div class="strip">{@render photo(drill, 40)}{@render photo(item('wrench'), 40)}<button class="add-photo" aria-label="Add photo"><Camera size={18} strokeWidth={SW} /></button></div>
			</div>

			<div class="chips">
				<button class="chip">Move</button>
				{#if !lentish}<button class="chip">Lend…</button>{/if}
				{#if st !== 'gone'}<button class="chip">Gone…</button>{/if}
				<button class="chip faint"><Sparkles size={14} strokeWidth={SW} /> Fill empty fields from photos</button>
			</div>

			{#if lentish}
				<div class="status {st}">
					<p>With <b>Jonas</b> since 12 Nov · due back 1 Dec{#if st === 'overdue'}<span class="late-t"> · 19 days overdue</span>{/if}</p>
					<p class="keeps">Its drawer stays Basement › Workbench</p>
					<button class="btn-main">Returned</button>
				</div>
			{:else if st === 'gone'}
				<div class="status gone">
					<p>Sold, 19 Dec 2026</p>
					<button class="btn-main">Not gone after all</button>
				</div>
			{/if}

			{#if st !== 'gone'}
				<h2>Needs a look · 1</h2>
				<div class="panel look">
					<p>Likely duplicate of <b>Cordless drill 18V</b> in {@render room(['Garage', 'Toolbox'])}</p>
					<div class="look-act">
						<button class="btn-line"><GitCompare size={15} strokeWidth={SW} /> Compare</button>
						<button class="btn-text">Not a duplicate</button>
					</div>
				</div>
			{/if}

			<h2>Details</h2>
			<div class="panel list">
				<div class="kv"><span>Asset tag</span><b class="mono">{drill.tag}</b><button class="btn-text">Reprint</button></div>
				<div class="kv"><span>Tags</span><span class="tags"><em>Tools</em><em>Power tools</em></span></div>
				<div class="kv"><span>Manufacturer</span><b>Bosch</b></div>
				<div class="kv"><span>Model</span><b>GSR 18V-55</b></div>
				<div class="kv"><span>Purchased from</span><b>Hornbach</b></div>
			</div>
			<div class="adds"><button>+ Serial</button><button>+ Price</button><button>+ Notes</button><button>+ Barcode</button></div>
			<button class="danger">Delete item</button>
		</main>
	{:else if screen === 'move'}
		{@render header('Move things', true)}
		<div class="taskbar"><span>Moving: scans go to this task</span><button>Done</button></div>
		<main>
			<p class="dest-lead">Scanned items go into</p>
			<button class="dest">{@render drawer('Shelf B', 'Basement', 'Basement', true)}</button>
			<p class="dest-hint">Scan another location to switch · tap to change</p>
			<button class="camrow"><Camera size={18} strokeWidth={SW} /> Camera off · BLE scanner only</button>
			<div class="tally">
				<span class="num">{moved}</span><span class="tally-l">moved this session</span>
				<button class="btn-text"><Undo2 size={15} strokeWidth={SW} /> Undo last</button>
			</div>
			<div class="panel list">
				{#each ps.log as r (r.id)}
					<div class="row" class:fresh={r.fresh} class:undone={r.status === 'undone'}>
						{@render photo(r.item, 44)}
						<div class="r-text">
							<div class="r-name">{r.item.name}</div>
							{#if r.status === 'queued'}<span class="room"><Loader size={12} class="spin" /> {r.note}</span>
							{:else if r.note === 'already here'}<span class="room">already here</span>
							{:else}{@render room(r.status === 'undone' ? r.item.path : ['Basement', 'Shelf B'])}{/if}
						</div>
						{#if r.status === 'done' && r.note !== 'already here'}<button class="btn-line sm" onclick={() => ps.undo(r)}><Undo2 size={14} strokeWidth={SW} /> Undo</button>{/if}
					</div>
				{/each}
			</div>
		</main>
		{#if ps.toast}
			<div class="toast"><span>{ps.toast.text}</span>{#if ps.toast.action}<button>{ps.toast.action}</button>{/if}</div>
		{/if}
		{@render tabs('')}
	{:else}
		<div class="camera">
			<div class="cam-top">
				<span class="ble on"><Bluetooth size={18} strokeWidth={SW} /> Scanner on</span>
				<button class="icon-btn" aria-label="Torch"><Flashlight size={22} strokeWidth={SW} /></button>
				<button class="icon-btn" aria-label="Close"><X size={24} strokeWidth={SW} /></button>
			</div>
			<div class="scene">
				<div class="box-edge"></div>
				<div class="sticker"><DataMatrix code="a1044" size={54} color="#181b1f" /><span class="mono">001<br /><u>044</u></span></div>
				<div class="finder" class:read={!!ps.scanRead}><i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i></div>
			</div>
			<div class="cam-bottom">
				{#if ps.scanRead}
					{#key ps.flashKey}
						<div class="slide-out" style="--rc:{rc(ps.scanRead.path[0])}">
							{@render photo(ps.scanRead, 50)}
							<div class="r-text"><div class="r-name">{ps.scanRead.name}</div>{@render room(ps.scanRead.path)}</div>
							<span class="mono r-tag">{ps.scanRead.tag}</span>
						</div>
					{/key}
				{:else if ps.flash === 'fail'}
					<p class="cam-hint fail">Couldn't read that. Hold steady, a hand's width away.</p>
				{:else}
					<p class="cam-hint">Point at an asset tag, location code or product barcode</p>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.cab {
		--steel: #16191d;
		--steel-2: #20242a;
		--steel-3: #2a2f36;
		--edge: #353b43;
		--text: #eef1f4;
		--text-2: #b6bec7;
		--text-3: #87929d;
		--paper: #f3f0e6;
		--task: #c6ef5e;
		--lend: #ffc24d;
		--late: #ff5f5f;
		--ok: #6fd49b;
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		overflow: hidden;
		background: var(--steel);
		color: var(--text);
		font-family: 'Chivo', system-ui, sans-serif;
		font-size: 15px;
		line-height: 1.45;
		font-variant-numeric: tabular-nums;
	}
	.cab ::selection { background: var(--text); color: var(--steel); }
	.cab.task { box-shadow: inset 0 0 0 3px var(--task); }
	.mono { font-family: 'Chivo Mono', ui-monospace, monospace; font-size: 0.88em; font-weight: 500; }
	button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
	button:focus-visible, a:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }

	.hdr { display: flex; align-items: center; gap: 10px; padding: 16px 16px 12px; background: var(--steel-2); border-bottom: 1px solid var(--edge); }
	.hdr h1 { flex: 1; margin: 0; font-size: 23px; font-weight: 800; letter-spacing: -0.01em; line-height: 1.1; }
	.icon-btn { display: grid; place-items: center; min-width: 44px; min-height: 44px; margin: -8px; }
	.ble { position: relative; display: inline-flex; align-items: center; gap: 6px; color: var(--text-2); font-size: 13px; }
	.ble i { position: absolute; right: -3px; top: -2px; width: 7px; height: 7px; border-radius: 50%; background: var(--ok); }
	main { flex: 1; overflow-y: auto; padding: 14px 14px 28px; scrollbar-width: thin; scrollbar-color: var(--edge) transparent; }
	.tabs { display: grid; grid-template-columns: repeat(5, 1fr); align-items: end; padding: 6px 4px 10px; background: var(--steel-2); border-top: 1px solid var(--edge); }
	.tabs button { display: flex; flex-direction: column; align-items: center; gap: 3px; min-height: 48px; justify-content: center; color: var(--text-3); font-size: 11px; font-weight: 600; }
	.tabs button.on { color: var(--text); }
	.tabs button.on span { border-bottom: 2px solid var(--text); }
	.tabs .disc { display: grid; place-items: center; width: 62px; height: 62px; margin-top: -30px; border-radius: 18px; background: var(--paper); color: var(--steel); box-shadow: 0 0 0 5px var(--steel-2), 0 8px 16px rgba(0, 0, 0, 0.55); }
	.badge-wrap { position: relative; display: inline-flex; }
	.count { position: absolute; top: -7px; right: -15px; min-width: 20px; padding: 0 5px; border-radius: 5px; background: var(--paper); color: var(--steel); font-size: 11px; line-height: 17px; font-weight: 800; }
	.dot { position: absolute; top: -2px; right: -4px; width: 9px; height: 9px; border-radius: 50%; background: var(--late); }

	h2 { margin: 24px 2px 8px; font-size: 15px; font-weight: 700; }
	.num { font-size: 46px; line-height: 0.95; font-weight: 900; letter-spacing: -0.03em; }
	.num small { font-size: 20px; font-weight: 600; color: var(--text-2); letter-spacing: 0; }
	.num.red { color: var(--late); }
	.qty { margin-left: 8px; font-weight: 800; color: var(--text-2); }

	.panel { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; background: var(--steel-2); border: 1px solid var(--edge); border-radius: 10px; text-align: left; }
	.panel.list { gap: 0; padding: 2px 12px; align-items: stretch; }
	.panel.late { border-color: color-mix(in oklab, var(--late) 55%, var(--edge)); }
	.p-title { font-weight: 700; margin-top: 6px; line-height: 1.2; }
	.p-sub { color: var(--text-2); font-size: 13px; line-height: 1.3; }
	.bars { display: flex; gap: 3px; width: 100%; height: 8px; margin: 6px 0 2px; }
	.bars i { border-radius: 2px; background: var(--rc); }

	.btn-main { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 52px; padding: 0 22px; border-radius: 10px; background: var(--paper); color: var(--steel); font-weight: 800; font-size: 16px; }
	.btn-main.sm { min-height: 36px; padding: 0 12px; font-size: 14px; }
	.btn-line { display: inline-flex; align-items: center; gap: 6px; min-height: 38px; padding: 0 12px; border: 1.5px solid var(--text-2); border-radius: 8px; font-weight: 700; font-size: 14px; }
	.btn-line.sm { min-height: 34px; padding: 0 10px; font-size: 13px; }
	.btn-text { display: inline-flex; align-items: center; gap: 5px; min-height: 40px; font-weight: 700; font-size: 14px; text-decoration: underline; text-underline-offset: 4px; text-decoration-color: var(--text-3); }

	.photo { display: inline-grid; place-items: center; flex-shrink: 0; border-radius: 8px; background: hsl(var(--h) 14% 28%); color: hsl(var(--h) 30% 88%); }
	.room { display: inline-flex; align-items: center; gap: 6px; color: var(--text-2); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.room i { flex-shrink: 0; width: 10px; height: 10px; border-radius: 3px; background: var(--rc); }

	/* the drawer front: translucent room colour, a lip, a paper slip in its window, a pull */
	.drawer { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 78px; padding: 12px 8px 10px; border-radius: 8px; background: color-mix(in oklab, var(--rc) 42%, var(--steel)); border: 1px solid color-mix(in oklab, var(--rc) 70%, white 10%); box-shadow: inset 0 2px 0 color-mix(in oklab, var(--rc) 55%, white 25%), inset 0 -6px 10px rgba(0, 0, 0, 0.25); }
	.slip { display: flex; flex-direction: column; align-items: center; min-width: 76%; padding: 3px 8px; background: var(--paper); color: #1b1e22; border-radius: 2px; line-height: 1.2; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.15); }
	.slip b { font-size: 13px; font-weight: 800; }
	.slip small { font-size: 10.5px; color: #4b5159; }
	.pull { width: 34%; height: 7px; border-radius: 4px; background: rgba(0, 0, 0, 0.35); box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.5); }
	.drawer.big { min-height: 118px; gap: 12px; }
	.drawer.big .slip { min-width: 70%; padding: 6px 12px; }
	.drawer.big .slip b { font-size: 22px; }
	.drawer.big .slip small { font-size: 13px; }
	.cabinet { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 6px; background: var(--steel-3); border: 1px solid var(--edge); border-radius: 12px; }

	/* home */
	.search { display: flex; align-items: center; gap: 10px; min-height: 50px; padding: 0 14px; background: var(--steel-2); border: 1px solid var(--edge); border-radius: 10px; color: var(--text-2); }
	.search span { flex: 1; }
	.search kbd { font: inherit; font-size: 12px; border: 1px solid var(--text-3); border-radius: 4px; padding: 0 6px; color: var(--text-3); }
	.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.shortcuts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
	.sc { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 12px; min-height: 92px; background: var(--steel-2); border: 1px solid var(--edge); border-radius: 10px; font-weight: 700; font-size: 14px; line-height: 1.2; text-align: left; }
	.sc em { font-style: normal; font-size: 10.5px; color: var(--text-2); white-space: nowrap; }
	.row { display: flex; align-items: center; gap: 12px; padding: 10px 0; }
	.row + .row { border-top: 1px solid var(--edge); }
	.row.fresh { animation: slidein 480ms cubic-bezier(0.16, 1, 0.3, 1); }
	@keyframes slidein { from { transform: translateX(40px); opacity: 0; } }
	.row.undone { opacity: 0.45; }
	.row.undone .r-name { text-decoration: line-through; }
	.r-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
	.r-name { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.r-tag.auto { color: var(--text-3); }

	/* item */
	.item-card { align-items: stretch; padding: 16px; }
	.hero { display: flex; justify-content: center; padding: 4px 0 14px; }
	.name { margin: 0; font-size: 25px; line-height: 1.1; font-weight: 800; letter-spacing: -0.015em; }
	.gone .name { color: var(--text-2); text-decoration: line-through; text-decoration-thickness: 2px; }
	.path { display: flex; align-items: center; flex-wrap: wrap; gap: 3px; margin-top: 8px; color: var(--text-2); font-size: 14px; }
	.path .sw { width: 12px; height: 12px; margin-right: 4px; border-radius: 3px; background: var(--rc); }
	.path a { color: var(--text); text-decoration: underline; text-decoration-color: var(--text-3); text-underline-offset: 3px; }
	.badge { align-self: flex-start; margin-top: 10px; padding: 3px 10px; border-radius: 6px; font-size: 13px; font-weight: 800; color: var(--steel); }
	.badge.lent { background: var(--lend); }
	.badge.overdue { background: var(--late); }
	.badge.gone { background: var(--text-3); }
	.strip { display: flex; gap: 8px; margin-top: 14px; }
	.add-photo { display: grid; place-items: center; width: 40px; height: 40px; border: 1.5px dashed var(--text-3); border-radius: 8px; color: var(--text-2); }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
	.chip { min-height: 36px; padding: 0 14px; background: var(--steel-2); border: 1px solid var(--edge); border-radius: 8px; font-weight: 700; font-size: 14px; }
	.chip.faint { display: inline-flex; align-items: center; gap: 6px; border-style: dashed; color: var(--text-2); font-weight: 500; }
	.status { display: flex; flex-direction: column; gap: 10px; margin-top: 16px; padding: 14px; border-radius: 10px; border: 1px solid; }
	.status.lent { background: color-mix(in oklab, var(--lend) 12%, var(--steel-2)); border-color: color-mix(in oklab, var(--lend) 50%, var(--edge)); }
	.status.overdue { background: color-mix(in oklab, var(--late) 12%, var(--steel-2)); border-color: color-mix(in oklab, var(--late) 50%, var(--edge)); }
	.status.gone { background: var(--steel-2); border-color: var(--edge); }
	.status p { margin: 0; font-size: 16px; }
	.status .keeps { font-size: 13px; color: var(--text-2); }
	.late-t { color: var(--late); font-weight: 700; }
	.look p { margin: 0 0 8px; }
	.look-act { display: flex; gap: 14px; align-items: center; }
	.kv { display: grid; grid-template-columns: 118px 1fr auto; align-items: center; gap: 8px; min-height: 46px; }
	.kv + .kv { border-top: 1px solid var(--edge); }
	.kv > span:first-child { color: var(--text-2); font-size: 13px; }
	.tags { display: flex; gap: 6px; flex-wrap: wrap; }
	.tags em { font-style: normal; font-size: 13px; font-weight: 600; padding: 1px 9px; background: var(--steel-3); border-radius: 6px; }
	.adds { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
	.adds button { min-height: 34px; padding: 0 12px; border: 1.5px dashed var(--text-3); border-radius: 8px; font-size: 13px; color: var(--text-2); font-weight: 600; }
	.danger { margin-top: 24px; min-height: 44px; color: var(--late); font-weight: 700; }

	/* move */
	.taskbar { display: flex; align-items: center; justify-content: space-between; padding: 8px 16px; background: var(--task); color: var(--steel); font-weight: 800; font-size: 14px; }
	.taskbar button { min-height: 32px; padding: 0 12px; border: 2px solid var(--steel); border-radius: 8px; }
	.dest-lead { margin: 2px 2px 8px; color: var(--text-2); font-size: 14px; }
	.dest { display: block; width: 100%; padding: 8px; background: var(--steel-3); border: 1px solid var(--edge); border-radius: 12px; }
	.dest-hint { margin: 8px 2px 0; color: var(--text-3); font-size: 12px; }
	.camrow { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 46px; margin-top: 12px; padding: 0 14px; border: 1px dashed var(--text-3); border-radius: 10px; color: var(--text-2); font-size: 14px; }
	.tally { display: flex; align-items: baseline; gap: 10px; margin: 20px 2px 8px; }
	.tally-l { flex: 1; color: var(--text-2); font-size: 14px; }
	:global(.cab .spin) { animation: spin 0.9s linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
	.toast { position: absolute; left: 12px; right: 12px; bottom: 88px; display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 10px; background: var(--paper); color: var(--steel); font-size: 13px; font-weight: 600; box-shadow: 0 10px 24px rgba(0, 0, 0, 0.55); }
	.toast span { flex: 1; }
	.toast button { font-weight: 800; text-decoration: underline; text-underline-offset: 3px; }

	/* scan */
	.camera { display: flex; flex-direction: column; height: 100%; background: #0c0d0f; }
	.cam-top { display: flex; align-items: center; gap: 22px; padding: 16px 20px; }
	.cam-top .ble { flex: 1; color: var(--text); font-weight: 600; }
	.scene { position: relative; flex: 1; overflow: hidden; background: #1a1c1f; }
	.box-edge { position: absolute; left: -10%; right: -10%; top: 30%; bottom: 18%; background: #4c3e2c; transform: rotate(-4deg); }
	.sticker { position: absolute; left: 50%; top: 48%; display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: #efece4; color: #181b1f; border-radius: 2px; transform: translate(-50%, -50%) rotate(-4deg); font-size: 15px; line-height: 1.05; }
	.finder { position: absolute; left: 50%; top: 48%; width: 220px; height: 150px; transform: translate(-50%, -50%); }
	.c { position: absolute; width: 28px; height: 28px; border: 0 solid var(--text); border-radius: 3px; }
	.tl { left: 0; top: 0; border-left-width: 4px; border-top-width: 4px; }
	.tr { right: 0; top: 0; border-right-width: 4px; border-top-width: 4px; }
	.bl { left: 0; bottom: 0; border-left-width: 4px; border-bottom-width: 4px; }
	.br { right: 0; bottom: 0; border-right-width: 4px; border-bottom-width: 4px; }
	.finder.read .c { border-color: var(--ok); }
	.cam-bottom { padding: 18px 16px 30px; min-height: 110px; overflow: hidden; }
	.slide-out { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 10px; background: color-mix(in oklab, var(--rc) 30%, var(--steel-2)); border: 1px solid var(--rc); box-shadow: inset 0 2px 0 color-mix(in oklab, var(--rc) 55%, white 25%); animation: drawer 460ms cubic-bezier(0.16, 1, 0.3, 1) both; }
	@keyframes drawer { from { transform: translateX(-105%); } }
	.cam-hint { margin: 0; text-align: center; color: var(--text-2); }
	.cam-hint.fail { color: var(--late); font-weight: 700; }

	.flash { position: absolute; inset: 0; z-index: 20; pointer-events: none; animation: frame 700ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
	.flash.ok { box-shadow: inset 0 0 0 10px var(--ok); }
	.flash.fail { box-shadow: inset 0 0 0 10px var(--late); animation-name: frame-fail; }
	@keyframes frame { from { opacity: 1; } to { opacity: 0; } }
	@keyframes frame-fail { 0%, 30%, 60% { opacity: 1; } 15%, 45% { opacity: 0.2; } 100% { opacity: 0; } }
	@media (prefers-reduced-motion: reduce) {
		.row.fresh, .slide-out { animation: none; }
		.flash { animation-duration: 1ms; }
	}
</style>
