<script lang="ts">
	/**
	 * PROTOTYPE variant B, "Shadow board" (dark): a workshop pegboard. Dark hardboard with perforations,
	 * chalky cream paint, safety yellow for what you can do. Every thing has a painted outline where it lives;
	 * lent or gone leaves the outline empty. Task mode is hazard tape. Scans drop into their slot.
	 */
	import {
		House, Search, ScanLine, ListChecks, Ellipsis, Bluetooth, Plus, ChevronLeft, ChevronRight, MapPin,
		Printer, Layers, Truck, Undo2, Sparkles, Camera, Flashlight, X, Loader, GitCompare, TriangleAlert
	} from 'lucide-svelte';
	import { ps, ITEMS, item, NEXT_TAG, DEST, type Screen } from './state.svelte';
	import DataMatrix from './DataMatrix.svelte';

	let { screen }: { screen: Screen } = $props();
	const drill = item('drill');
	const st = $derived(ps.itemState);
	const lentish = $derived(st === 'lent' || st === 'overdue');
	const moved = $derived(ps.log.filter((r) => r.status === 'done' && r.note !== 'already here').length);
	const SW = 2;
</script>

{#snippet slot(it: (typeof ITEMS)[number], size: number, empty: '' | 'lent' | 'overdue' | 'gone' = '', drop = false)}
	{@const Icon = it.icon}
	<span class="slot {empty}" class:drop style="width:{size}px;height:{size}px;--h:{it.hue}">
		{#if empty}
			<span class="slot-label">{empty === 'gone' ? 'Gone' : 'Lent'}</span>
		{:else}
			<span class="photo"><Icon size={Math.round(size * 0.48)} strokeWidth={1.6} /></span>
		{/if}
	</span>
{/snippet}

{#snippet header(title: string, back = false)}
	<header class="hdr">
		{#if back}<button class="icon-btn" aria-label="Back"><ChevronLeft size={24} strokeWidth={SW} /></button>{/if}
		<h1>{title}</h1>
		<span class="ble" title="BLE scanner connected"><Bluetooth size={18} strokeWidth={SW} /><i></i></span>
		{#if !back}<button class="btn-yellow sm"><Plus size={16} strokeWidth={2.75} /> Add</button>{/if}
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

{#snippet row(it: (typeof ITEMS)[number], sub: string)}
	<div class="hook-row">
		{@render slot(it, 46)}
		<div class="r-text">
			<div class="r-name">{it.name}{#if it.qty}<span class="qty">{it.qty} pcs</span>{/if}</div>
			<div class="r-sub">{sub}</div>
		</div>
		<span class="mono r-tag" class:auto={it.tag.startsWith('999')}>{it.tag}</span>
	</div>
{/snippet}

<div class="brd" class:task={screen === 'move'}>
	{#key ps.flashKey}{#if ps.flash}<div class="flash {ps.flash}"></div>{/if}{/key}

	{#if screen === 'home'}
		{@render header('Home')}
		<main>
			<label class="search"><Search size={18} strokeWidth={SW} /><span>Search everything</span><kbd>/</kbd></label>

			<h2>Needs attention</h2>
			<div class="pair">
				<button class="board-panel">
					<span class="num">12</span>
					<span class="p-title">problems in Cleanup</span>
					<span class="p-sub">Basement 5 · Office 4 · 3 more</span>
				</button>
				<button class="board-panel overdue">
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

			<h2>Recently added</h2>
			<div class="board-panel list">
				{@render row(item('hdmi'), 'Office › Cable box')}
				{@render row(item('tent'), 'Basement › Shelf B › Top')}
				{@render row(item('phones'), 'Office › Desk drawer')}
			</div>

			<h2>Recent places</h2>
			<div class="places">
				{#each [['Basement', 'Shelf B'], ['Office', 'Cable box'], ['Garage', 'Wall rack']] as p (p.join())}
					<button class="place"><MapPin size={15} strokeWidth={SW} />{p[0]}<ChevronRight size={13} /><b>{p[1]}</b></button>
				{/each}
			</div>
		</main>
		{@render tabs('home')}
	{:else if screen === 'item'}
		{@render header('Item', true)}
		<main>
			<div class="board-panel item-card">
				<div class="hero">
					{@render slot(drill, 150, st === 'home' ? '' : st)}
					{#if st !== 'home'}
						<span class="hero-note">{st === 'gone' ? 'Sold · 19 Dec 2026' : 'With Jonas'}</span>
					{/if}
				</div>
				<h2 class="name">{drill.name}</h2>
				<div class="path">
					<a href="#loc">Home</a><ChevronRight size={14} /><a href="#loc">Basement</a><ChevronRight size={14} /><a href="#loc">Workbench</a>
				</div>
				{#if st !== 'home'}
					<span class="tagpill {st}">{st === 'gone' ? 'Gone · sold' : st === 'overdue' ? 'Lent out · 19 days overdue' : 'Lent out'}</span>
				{/if}
				<div class="strip">
					{@render slot(drill, 42)}{@render slot(item('wrench'), 42)}
					<button class="add-photo" aria-label="Add photo"><Camera size={18} strokeWidth={SW} /></button>
				</div>
			</div>

			<div class="chips">
				<button class="chip">Move</button>
				{#if !lentish}<button class="chip">Lend…</button>{/if}
				{#if st !== 'gone'}<button class="chip">Gone…</button>{/if}
				<button class="chip faint"><Sparkles size={14} strokeWidth={SW} /> Fill empty fields from photos</button>
			</div>

			{#if lentish}
				<div class="status {st}">
					<p>With <b>Jonas</b> since 12 Nov · due back 1 Dec{#if st === 'overdue'}<span class="late"> · 19 days overdue</span>{/if}</p>
					<button class="btn-yellow">Returned</button>
				</div>
			{:else if st === 'gone'}
				<div class="status gone">
					<p>Sold, 19 Dec 2026</p>
					<button class="btn-yellow">Not gone after all</button>
				</div>
			{/if}

			{#if st !== 'gone'}
				<h2>Needs a look · 1</h2>
				<div class="board-panel look">
					<TriangleAlert size={22} strokeWidth={SW} class="warn-ic" />
					<div>
						<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
						<div class="look-act">
							<button class="btn-paint sm"><GitCompare size={15} strokeWidth={SW} /> Compare</button>
							<button class="btn-text">Not a duplicate</button>
						</div>
					</div>
				</div>
			{/if}

			<h2>Details</h2>
			<div class="board-panel list">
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
		<div class="hazard"><span>Moving · scans go to this task</span><button>Done</button></div>
		<main>
			<button class="dest">
				<span class="dest-lead">Scanned items go to</span>
				<span class="dest-path"><MapPin size={24} strokeWidth={2.5} />{DEST.slice(1).join(' › ')}</span>
				<span class="dest-hint">Scan another location to switch · tap to change</span>
			</button>
			<button class="camrow"><Camera size={18} strokeWidth={SW} /> Camera off · BLE scanner only</button>
			<div class="tally">
				<span class="num">{moved}</span><span class="tally-l">moved this session</span>
				<button class="btn-text"><Undo2 size={15} strokeWidth={SW} /> Undo last</button>
			</div>
			<div class="board-panel list">
				{#each ps.log as r (r.id)}
					<div class="hook-row" class:undone={r.status === 'undone'}>
						{@render slot(r.item, 46, '', r.fresh)}
						<div class="r-text">
							<div class="r-name">{r.item.name}</div>
							<div class="r-sub">
								{#if r.status === 'queued'}<Loader size={12} class="spin" /> {r.note}{:else if r.note === 'already here'}already here{:else}→ Shelf B · {r.note}{/if}
							</div>
						</div>
						{#if r.status === 'done' && r.note !== 'already here'}<button class="btn-paint sm" onclick={() => ps.undo(r)}><Undo2 size={14} strokeWidth={SW} /> Undo</button>{/if}
					</div>
				{/each}
			</div>
		</main>
		{#if ps.toast}
			<div class="toast"><TriangleAlert size={18} strokeWidth={SW} /><span>{ps.toast.text}</span>{#if ps.toast.action}<button>{ps.toast.action}</button>{/if}</div>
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
				<div class="sticker"><DataMatrix code="a1044" size={54} color="#1f1a15" /><span class="mono">001<br /><u>044</u></span></div>
				<div class="finder" class:read={!!ps.scanRead}>
					<i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i>
				</div>
				{#if ps.scanRead}
					{#key ps.flashKey}
						<svg class="paintline" viewBox="0 0 390 520" aria-hidden="true"><rect x="110" y="196" width="170" height="108" rx="14" /></svg>
					{/key}
				{/if}
			</div>
			<div class="cam-bottom">
				{#if ps.scanRead}
					{#key ps.flashKey}
						<div class="readout">
							{@render slot(ps.scanRead, 50)}
							<div class="r-text"><div class="r-name">{ps.scanRead.name}</div><div class="r-sub"><span class="mono">{ps.scanRead.tag}</span> · opening item…</div></div>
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
	.brd {
		--board: #1f1a15;
		--board-2: #2a241e;
		--perf: #0f0c0a;
		--paint: #efe6d2;
		--paint-2: #c3b79f;
		--paint-3: #93876f;
		--edge: #3d342b;
		--yellow: #ffc533;
		--lend: #ff9a3c;
		--alert: #ff5d4d;
		--ok: #67d293;
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		overflow: hidden;
		background-color: var(--board);
		background-image: radial-gradient(circle at center, var(--perf) 0 2.2px, transparent 2.6px);
		background-size: 22px 22px;
		background-position: 11px 11px;
		color: var(--paint);
		font-family: 'Barlow', system-ui, sans-serif;
		font-size: 15.5px;
		line-height: 1.45;
		font-variant-numeric: tabular-nums;
	}
	.brd ::selection { background: var(--yellow); color: var(--board); }
	.brd.task { box-shadow: inset 0 0 0 3px var(--yellow); }
	.mono { font-family: 'Martian Mono', ui-monospace, monospace; font-size: 0.82em; font-weight: 500; }
	button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
	button:focus-visible, a:focus-visible { outline: 2px solid var(--yellow); outline-offset: 2px; }

	/* painted labels: condensed caps, like stencilled shelf labels */
	h1, h2, .p-title, .tabs span, .chip, .btn-yellow, .btn-paint, .hazard span, .slot-label, .tagpill {
		font-family: 'Barlow Semi Condensed', 'Barlow', sans-serif;
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.hdr { display: flex; align-items: center; gap: 10px; padding: 16px 16px 12px; background: var(--board); border-bottom: 1px solid var(--edge); }
	.hdr h1 { flex: 1; margin: 0; font-size: 24px; font-weight: 700; line-height: 1.1; }
	.icon-btn { display: grid; place-items: center; min-width: 44px; min-height: 44px; margin: -8px; }
	.ble { position: relative; display: inline-flex; align-items: center; gap: 6px; color: var(--paint-2); font-size: 13px; }
	.ble i { position: absolute; right: -3px; top: -2px; width: 7px; height: 7px; border-radius: 50%; background: var(--ok); }
	main { flex: 1; overflow-y: auto; padding: 14px 14px 28px; scrollbar-width: thin; scrollbar-color: var(--edge) transparent; }
	.tabs { display: grid; grid-template-columns: repeat(5, 1fr); align-items: end; padding: 6px 4px 10px; background: var(--board-2); border-top: 1px solid var(--edge); }
	.tabs button { display: flex; flex-direction: column; align-items: center; gap: 3px; min-height: 48px; justify-content: center; color: var(--paint-3); }
	.tabs span { font-size: 11px; font-weight: 600; }
	.tabs button.on { color: var(--yellow); }
	.tabs .disc { display: grid; place-items: center; width: 62px; height: 62px; margin-top: -30px; border-radius: 50%; background: var(--yellow); color: var(--board); box-shadow: 0 0 0 5px var(--board-2), 0 8px 16px rgba(0, 0, 0, 0.55); }
	.badge-wrap { position: relative; display: inline-flex; }
	.count { position: absolute; top: -7px; right: -15px; min-width: 20px; padding: 0 5px; border-radius: 4px; background: var(--paint); color: var(--board); font-size: 11px; line-height: 17px; font-weight: 800; }
	.dot { position: absolute; top: -2px; right: -4px; width: 9px; height: 9px; border-radius: 50%; background: var(--alert); }

	h2 { margin: 24px 2px 8px; font-size: 15px; font-weight: 700; color: var(--paint-2); }
	.num { font-family: 'Barlow Condensed', 'Barlow', sans-serif; font-size: 50px; line-height: 0.9; font-weight: 700; }
	.num small { font-size: 22px; font-weight: 600; color: var(--paint-2); }
	.num.red { color: var(--alert); }
	.qty { margin-left: 8px; font-size: 12px; font-weight: 700; color: var(--board); background: var(--paint-2); padding: 1px 6px; border-radius: 3px; vertical-align: 2px; }

	.board-panel { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; background: var(--board-2); border: 1px solid var(--edge); border-radius: 10px; text-align: left; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35); }
	.board-panel.list { gap: 0; padding: 4px 12px; align-items: stretch; }
	.board-panel.overdue { border-color: color-mix(in oklab, var(--alert) 60%, var(--edge)); }
	.p-title { font-size: 15px; font-weight: 700; margin-top: 6px; line-height: 1.15; }
	.p-sub { color: var(--paint-2); font-size: 13px; line-height: 1.3; }

	.btn-yellow { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 52px; padding: 0 22px; border-radius: 8px; background: var(--yellow); color: var(--board); font-weight: 700; font-size: 17px; box-shadow: 0 2px 0 #b8861a; }
	.btn-yellow.sm { min-height: 36px; padding: 0 12px; font-size: 14px; }
	.btn-yellow:active { transform: translateY(1px); box-shadow: none; }
	.btn-paint { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px; border: 2px solid var(--paint); border-radius: 8px; font-weight: 700; font-size: 14px; }
	.btn-text { display: inline-flex; align-items: center; gap: 5px; min-height: 40px; color: var(--yellow); font-weight: 600; font-size: 14px; }

	/* the slot: a painted outline where the thing hangs */
	.slot { position: relative; display: inline-grid; place-items: center; flex-shrink: 0; border-radius: 9px; outline: 2px solid var(--paint); outline-offset: 3px; }
	.slot .photo { display: grid; place-items: center; width: 100%; height: 100%; border-radius: 8px; background: linear-gradient(160deg, hsl(var(--h) 22% 34%), hsl(var(--h) 18% 20%)); color: hsl(var(--h) 35% 88%); }
	.slot.lent, .slot.overdue, .slot.gone { outline: 2px dashed var(--lend); background: color-mix(in oklab, var(--board) 70%, black); }
	.slot.overdue { outline-color: var(--alert); }
	.slot.gone { outline-style: dotted; outline-color: var(--paint-3); }
	.slot-label { font-size: 13px; font-weight: 700; color: var(--paint-2); }
	.slot.drop .photo { animation: hang 520ms cubic-bezier(0.16, 1, 0.3, 1); }
	.slot.drop { animation: paint 520ms cubic-bezier(0.16, 1, 0.3, 1); }
	@keyframes hang { 0% { transform: translateY(-18px) rotate(-6deg); opacity: 0; } 60% { opacity: 1; } 100% { transform: none; } }
	@keyframes paint { 0% { outline-color: transparent; outline-offset: 10px; } 100% { outline-color: var(--paint); outline-offset: 3px; } }

	.hook-row { display: flex; align-items: center; gap: 14px; padding: 11px 2px 11px 4px; }
	.hook-row + .hook-row { border-top: 1px solid var(--edge); }
	.hook-row.undone { opacity: 0.45; }
	.hook-row.undone .r-name { text-decoration: line-through; }
	.r-text { flex: 1; min-width: 0; }
	.r-name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.r-sub { display: flex; align-items: center; gap: 4px; color: var(--paint-2); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.r-tag { color: var(--paint); }
	.r-tag.auto { color: var(--paint-3); }

	/* home */
	.search { display: flex; align-items: center; gap: 10px; min-height: 50px; padding: 0 14px; background: var(--board-2); border: 1px solid var(--edge); border-radius: 10px; color: var(--paint-2); }
	.search span { flex: 1; }
	.search kbd { font: inherit; font-size: 12px; border: 1px solid var(--paint-3); border-radius: 4px; padding: 0 6px; color: var(--paint-3); }
	.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.shortcuts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
	.sc { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 12px; min-height: 92px; background: var(--board-2); border: 1px solid var(--edge); border-radius: 10px; font-weight: 600; font-size: 14px; line-height: 1.2; text-align: left; color: var(--paint); }
	.sc :global(svg) { color: var(--yellow); }
	.sc em { white-space: nowrap; font-style: normal; font-size: 10px; color: var(--paint-2); }
	.places { display: flex; flex-wrap: wrap; gap: 8px; }
	.place { display: inline-flex; align-items: center; gap: 4px; min-height: 40px; padding: 0 12px; background: var(--board-2); border: 1px solid var(--edge); border-radius: 8px; font-size: 13px; color: var(--paint-2); }
	.place b { color: var(--paint); font-weight: 600; }

	/* item */
	.item-card { align-items: stretch; padding: 16px; }
	.hero { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 10px 0 16px; }
	.hero-note { color: var(--paint-2); font-size: 14px; }
	.name { margin: 0; color: var(--paint); font-size: 26px; line-height: 1.05; letter-spacing: 0.02em; }
	.path { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; margin-top: 8px; color: var(--paint-2); font-size: 14px; }
	.path a { color: var(--paint); text-decoration: underline; text-decoration-color: var(--paint-3); text-underline-offset: 3px; }
	.tagpill { align-self: flex-start; margin-top: 10px; padding: 3px 10px; border-radius: 4px; font-size: 13px; font-weight: 700; color: var(--board); }
	.tagpill.lent { background: var(--lend); }
	.tagpill.overdue { background: var(--alert); }
	.tagpill.gone { background: var(--paint-3); }
	.strip { display: flex; gap: 14px; margin-top: 16px; padding-left: 4px; }
	.add-photo { display: grid; place-items: center; width: 42px; height: 42px; border: 2px dashed var(--paint-3); border-radius: 8px; color: var(--paint-2); }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
	.chip { min-height: 36px; padding: 0 14px; background: var(--board-2); border: 1px solid var(--paint-3); border-radius: 8px; font-weight: 700; font-size: 14px; }
	.chip.faint { display: inline-flex; align-items: center; gap: 6px; border-style: dashed; color: var(--paint-2); text-transform: none; letter-spacing: 0; font-family: 'Barlow', sans-serif; font-weight: 500; }
	.status { display: flex; flex-direction: column; gap: 12px; margin-top: 16px; padding: 14px; border-radius: 10px; border: 1px solid; }
	.status.lent { background: color-mix(in oklab, var(--lend) 14%, var(--board-2)); border-color: color-mix(in oklab, var(--lend) 50%, var(--edge)); }
	.status.overdue { background: color-mix(in oklab, var(--alert) 14%, var(--board-2)); border-color: color-mix(in oklab, var(--alert) 50%, var(--edge)); }
	.status.gone { background: var(--board-2); border-color: var(--edge); }
	.status p { margin: 0; font-size: 16px; }
	.late { color: var(--alert); font-weight: 700; }
	.look { flex-direction: row; gap: 12px; }
	:global(.brd .warn-ic) { flex-shrink: 0; color: var(--yellow); margin-top: 2px; }
	.look p { margin: 0 0 8px; }
	.look-act { display: flex; gap: 14px; align-items: center; }
	.kv { display: grid; grid-template-columns: 118px 1fr auto; align-items: center; gap: 8px; min-height: 46px; }
	.kv + .kv { border-top: 1px solid var(--edge); }
	.kv > span:first-child { color: var(--paint-2); font-size: 13px; }
	.kv b { font-weight: 600; }
	.tags { display: flex; gap: 6px; flex-wrap: wrap; }
	.tags em { font-style: normal; font-size: 13px; font-weight: 600; padding: 1px 9px; background: var(--edge); border-radius: 4px; }
	.adds { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
	.adds button { min-height: 34px; padding: 0 12px; border: 2px dashed var(--paint-3); border-radius: 8px; font-size: 13px; color: var(--paint-2); font-weight: 600; }
	.danger { margin-top: 24px; min-height: 44px; color: var(--alert); font-weight: 600; }

	/* move */
	.hazard { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 10px; background: repeating-linear-gradient(-45deg, var(--yellow) 0 12px, #15110d 12px 24px); }
	.hazard span { padding: 3px 8px; background: var(--yellow); color: var(--board); font-weight: 700; font-size: 14px; border-radius: 3px; }
	.hazard button { min-height: 32px; padding: 0 12px; background: var(--board); color: var(--yellow); border-radius: 6px; font-weight: 700; font-family: 'Barlow Semi Condensed', sans-serif; text-transform: uppercase; letter-spacing: 0.05em; }
	.dest { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; padding: 16px; background: color-mix(in oklab, var(--yellow) 10%, var(--board-2)); border: 2px solid var(--yellow); border-radius: 10px; text-align: left; }
	.dest-lead { color: var(--paint-2); font-size: 14px; }
	.dest-path { display: flex; align-items: center; gap: 8px; font-size: 26px; font-weight: 700; line-height: 1.1; font-family: 'Barlow Semi Condensed', sans-serif; }
	.dest-path :global(svg) { color: var(--yellow); }
	.dest-hint { color: var(--paint-3); font-size: 12px; margin-top: 4px; }
	.camrow { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 46px; margin-top: 10px; padding: 0 14px; background: var(--board-2); border: 1px dashed var(--paint-3); border-radius: 10px; color: var(--paint-2); font-size: 14px; }
	.tally { display: flex; align-items: baseline; gap: 10px; margin: 20px 2px 8px; }
	.tally-l { flex: 1; color: var(--paint-2); font-size: 14px; }
	:global(.brd .spin) { animation: spin 0.9s linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
	.toast { position: absolute; left: 12px; right: 12px; bottom: 88px; display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 10px; background: var(--paint); color: var(--board); font-size: 13px; font-weight: 600; box-shadow: 0 10px 24px rgba(0, 0, 0, 0.55); }
	.toast span { flex: 1; }
	.toast button { font-weight: 800; color: var(--board); text-decoration: underline; text-underline-offset: 3px; }

	/* scan */
	.camera { display: flex; flex-direction: column; height: 100%; background: #0c0a08; }
	.cam-top { display: flex; align-items: center; gap: 22px; padding: 16px 20px; }
	.cam-top .ble { flex: 1; color: var(--paint); font-weight: 600; }
	.scene { position: relative; flex: 1; overflow: hidden; background: radial-gradient(120% 80% at 50% 45%, #3a342b 0%, #1a1713 60%, #0b0b0a 100%); }
	.box-edge { position: absolute; left: -10%; right: -10%; top: 30%; bottom: 18%; background: linear-gradient(180deg, #8a6a43, #6d5233); transform: rotate(-4deg); filter: brightness(0.55); }
	.sticker { position: absolute; left: 50%; top: 48%; display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: #efece4; color: #1f1a15; border-radius: 2px; transform: translate(-50%, -50%) rotate(-4deg); font-size: 15px; line-height: 1.05; }
	.finder { position: absolute; left: 50%; top: 48%; width: 220px; height: 150px; transform: translate(-50%, -50%); }
	.c { position: absolute; width: 30px; height: 30px; border: 0 solid var(--yellow); border-radius: 4px; }
	.tl { left: 0; top: 0; border-left-width: 5px; border-top-width: 5px; }
	.tr { right: 0; top: 0; border-right-width: 5px; border-top-width: 5px; }
	.bl { left: 0; bottom: 0; border-left-width: 5px; border-bottom-width: 5px; }
	.br { right: 0; bottom: 0; border-right-width: 5px; border-bottom-width: 5px; }
	.finder.read .c { opacity: 0; transition: opacity 150ms; }
	.paintline { position: absolute; inset: 0; width: 100%; height: 100%; }
	.paintline rect { fill: none; stroke: var(--ok); stroke-width: 4; stroke-dasharray: 560; stroke-dashoffset: 560; animation: draw 420ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
	@keyframes draw { to { stroke-dashoffset: 0; } }
	.cam-bottom { padding: 18px 16px 30px; min-height: 110px; }
	.readout { display: flex; align-items: center; gap: 16px; padding: 14px; background: var(--board-2); border: 2px solid var(--ok); border-radius: 10px; animation: up 380ms 120ms cubic-bezier(0.16, 1, 0.3, 1) both; }
	@keyframes up { from { transform: translateY(24px); opacity: 0; } }
	.cam-hint { margin: 0; text-align: center; color: var(--paint-2); }
	.cam-hint.fail { color: var(--alert); font-weight: 700; }

	.flash { position: absolute; inset: 0; z-index: 20; pointer-events: none; animation: frame 700ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
	.flash.ok { box-shadow: inset 0 0 0 10px var(--ok); }
	.flash.fail { box-shadow: inset 0 0 0 10px var(--alert); animation: shake 420ms ease-out, frame 800ms forwards; }
	@keyframes frame { from { opacity: 1; } to { opacity: 0; } }
	@keyframes shake { 0%, 100% { transform: none; } 20% { transform: translateX(-6px); } 40% { transform: translateX(6px); } 60% { transform: translateX(-4px); } 80% { transform: translateX(3px); } }
	@media (prefers-reduced-motion: reduce) {
		.slot.drop, .slot.drop .photo, .readout, .paintline rect { animation: none; stroke-dashoffset: 0; }
		.flash { animation-duration: 1ms; }
	}
</style>
