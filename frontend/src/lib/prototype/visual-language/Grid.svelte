<script lang="ts">
	/**
	 * PROTOTYPE variant E, "Grid specimen" (dark): a Crouwel-style grid poster on deep ultramarine.
	 * Everything snaps to an 8px construction grid that stays faintly visible; square corners, hairlines.
	 * Big numbers and asset tag numbers are built from square modules, the same modules as the Data Matrix
	 * stickers, and assemble module by module. Vermilion is the one rebellion: attention only.
	 * Task mode is a real grid state: the construction grid lights up and the header inverts.
	 */
	import {
		House, Search, ScanLine, ListChecks, Ellipsis, Bluetooth, Plus, ChevronLeft, ChevronRight,
		Printer, Layers, Truck, Undo2, Sparkles, Camera, Flashlight, X, Loader, GitCompare
	} from 'lucide-svelte';
	import { ps, ITEMS, item, NEXT_TAG, type Screen } from './state.svelte';
	import DataMatrix from './DataMatrix.svelte';
	import ModNum from './ModNum.svelte';

	let { screen }: { screen: Screen } = $props();
	const drill = item('drill');
	const st = $derived(ps.itemState);
	const lentish = $derived(st === 'lent' || st === 'overdue');
	const moved = $derived(ps.log.filter((r) => r.status === 'done' && r.note !== 'already here').length);
	const SW = 2;
</script>

{#snippet photo(it: (typeof ITEMS)[number], size: number)}
	{@const Icon = it.icon}
	<span class="photo" style="width:{size}px;height:{size}px;--h:{it.hue}"><Icon size={Math.round(size * 0.5)} strokeWidth={1.6} /></span>
{/snippet}

{#snippet header(title: string, back = false, inverted = false)}
	<header class="hdr" class:inv={inverted}>
		{#if back}<button class="icon-btn" aria-label="Back"><ChevronLeft size={24} strokeWidth={SW} /></button>{/if}
		<h1>{title}</h1>
		<span class="ble" title="BLE scanner connected"><Bluetooth size={18} strokeWidth={SW} /><i></i></span>
		{#if !back}<button class="btn-white sm"><Plus size={16} strokeWidth={2.75} /> Add</button>{/if}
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
	<div class="row">
		{@render photo(it, 48)}
		<div class="r-text">
			<div class="r-name">{it.name}{#if it.qty}<span class="qty">×{it.qty}</span>{/if}</div>
			<div class="r-sub">{sub}</div>
		</div>
		<span class="mono r-tag" class:auto={it.tag.startsWith('999')}>{it.tag}</span>
	</div>
{/snippet}

<div class="grd" class:task={screen === 'move'}>
	{#key ps.flashKey}{#if ps.flash}<div class="flash {ps.flash}"></div>{/if}{/key}

	{#if screen === 'home'}
		{@render header('Home')}
		<main>
			<label class="search"><Search size={18} strokeWidth={SW} /><span>Search everything</span><kbd>/</kbd></label>

			<h2>Needs attention</h2>
			<div class="pair">
				<button class="cell">
					<ModNum text="12" m={7} />
					<span class="p-title">to fix in Cleanup</span>
					<span class="p-sub">Basement 5 · Office 4 · 3 more</span>
				</button>
				<button class="cell alert">
					<span class="frac"><ModNum text="1" m={7} color="var(--verm)" /><ModNum text="/3" m={4} color="var(--text-2)" /></span>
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
			<div class="list">
				{@render row(item('hdmi'), 'Office › Cable box')}
				{@render row(item('tent'), 'Basement › Shelf B › Top')}
				{@render row(item('phones'), 'Office › Desk drawer')}
			</div>

			<h2>Recent places</h2>
			<div class="places">
				{#each [['Basement', 'Shelf B'], ['Office', 'Cable box'], ['Garage', 'Wall rack']] as p (p.join())}
					<button class="place"><span>{p[0]}</span><b>{p[1]}</b></button>
				{/each}
			</div>
		</main>
		{@render tabs('home')}
	{:else if screen === 'item'}
		{@render header('Item', true)}
		<main>
			<div class="item-card" class:gone={st === 'gone'}>
				<div class="hero">{@render photo(drill, 136)}
					<div class="tagnum">
						<span class="tn-label">Asset tag</span>
						<ModNum text={drill.tag} m={4} />
					</div>
				</div>
				<h2 class="name">{drill.name}</h2>
				<div class="path"><a href="#loc">Home</a><ChevronRight size={13} /><a href="#loc">Basement</a><ChevronRight size={13} /><a href="#loc">Workbench</a></div>
				{#if st !== 'home'}
					<span class="state {st}">{st === 'gone' ? 'Gone · sold' : st === 'overdue' ? 'Lent out · 19 days overdue' : 'Lent out'}</span>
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
					<button class="btn-white">Returned</button>
				</div>
			{:else if st === 'gone'}
				<div class="status gone">
					<p>Sold, 19 Dec 2026</p>
					<button class="btn-white">Not gone after all</button>
				</div>
			{/if}

			{#if st !== 'gone'}
				<h2>Needs a look · 1</h2>
				<div class="look">
					<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
					<div class="look-act">
						<button class="btn-line"><GitCompare size={15} strokeWidth={SW} /> Compare</button>
						<button class="btn-text">Not a duplicate</button>
					</div>
				</div>
			{/if}

			<h2>Details</h2>
			<div class="list">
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
		{@render header('Move things', true, true)}
		<div class="taskbar"><span>Moving: scans go to this task</span><button>Done</button></div>
		<main>
			<button class="dest">
				<span class="dest-lead">Scanned items go to</span>
				<span class="dest-path">Basement › Shelf B</span>
				<span class="dest-hint">Scan another location to switch · tap to change</span>
			</button>
			<button class="camrow"><Camera size={18} strokeWidth={SW} /> Camera off · BLE scanner only</button>
			<div class="tally">
				{#key moved}<ModNum text={String(moved)} m={7} />{/key}
				<span class="tally-l">moved this session</span>
				<button class="btn-text"><Undo2 size={15} strokeWidth={SW} /> Undo last</button>
			</div>
			<div class="list">
				{#each ps.log as r (r.id)}
					<div class="row" class:fresh={r.fresh} class:undone={r.status === 'undone'}>
						{@render photo(r.item, 48)}
						<div class="r-text">
							<div class="r-name">{r.item.name}</div>
							<div class="r-sub">
								{#if r.status === 'queued'}<Loader size={12} class="spin" /> {r.note}{:else if r.note === 'already here'}already here{:else}→ Shelf B · {r.note}{/if}
							</div>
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
				<div class="sticker"><DataMatrix code="a1044" size={54} color="#101a5c" /><span class="mono">001<br /><u>044</u></span></div>
				<div class="finder" class:read={!!ps.scanRead}><i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i></div>
			</div>
			<div class="cam-bottom">
				{#if ps.scanRead}
					{#key ps.flashKey}
						<div class="readout">
							<ModNum text={ps.scanRead.tag} m={6} />
							<div class="ro-line">{@render photo(ps.scanRead, 40)}<div class="r-text"><div class="r-name">{ps.scanRead.name}</div><div class="r-sub">opening item…</div></div></div>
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
	.grd {
		--ground: #121c66;
		--ground-2: #18237a;
		--line: rgba(255, 255, 255, 0.16);
		--grid: rgba(255, 255, 255, 0.045);
		--text: #ffffff;
		--text-2: #c3c9f0;
		--text-3: #9099d4;
		--verm: #ff5a3c;
		--lend: #ffd166;
		--ok: #5fe3a1;
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		overflow: hidden;
		background-color: var(--ground);
		background-image: linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px);
		background-size: 8px 8px;
		color: var(--text);
		font-family: 'Geist', system-ui, sans-serif;
		font-size: 15px;
		line-height: 1.45;
		font-variant-numeric: tabular-nums;
		transition: background-color 300ms;
	}
	.grd ::selection { background: var(--text); color: var(--ground); }
	.grd.task { --grid: rgba(255, 255, 255, 0.13); box-shadow: inset 0 0 0 3px var(--text); }
	.mono { font-family: 'Geist Mono', ui-monospace, monospace; font-size: 0.9em; }
	button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
	button:focus-visible, a:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }

	.hdr { display: flex; align-items: center; gap: 10px; padding: 16px 16px 12px; background: var(--ground); border-bottom: 1px solid var(--line); }
	.hdr.inv { background: var(--text); color: var(--ground); }
	.hdr.inv .ble { color: var(--ground); }
	.hdr h1 { flex: 1; margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; }
	.icon-btn { display: grid; place-items: center; min-width: 44px; min-height: 44px; margin: -8px; }
	.ble { position: relative; display: inline-flex; align-items: center; gap: 6px; color: var(--text-2); font-size: 13px; }
	.ble i { position: absolute; right: -3px; top: -2px; width: 7px; height: 7px; background: var(--ok); }
	main { flex: 1; overflow-y: auto; padding: 16px 16px 32px; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
	.tabs { display: grid; grid-template-columns: repeat(5, 1fr); align-items: end; padding: 8px 4px 10px; background: var(--ground); border-top: 1px solid var(--line); }
	.tabs button { display: flex; flex-direction: column; align-items: center; gap: 3px; min-height: 48px; justify-content: center; color: var(--text-3); font-size: 11px; font-weight: 500; }
	.tabs button.on { color: var(--text); font-weight: 700; }
	.tabs .disc { display: grid; place-items: center; width: 64px; height: 64px; margin-top: -32px; background: var(--text); color: var(--ground); box-shadow: 0 0 0 4px var(--ground); }
	.badge-wrap { position: relative; display: inline-flex; }
	.count { position: absolute; top: -8px; right: -16px; min-width: 20px; padding: 0 5px; background: var(--verm); color: var(--text); font-size: 11px; line-height: 16px; font-weight: 700; }
	.dot { position: absolute; top: -2px; right: -4px; width: 8px; height: 8px; background: var(--verm); }

	h2 { margin: 32px 0 8px; font-size: 13px; font-weight: 600; color: var(--text-2); letter-spacing: 0; }
	.qty { margin-left: 8px; font-weight: 700; color: var(--text-2); }

	.btn-white { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 56px; padding: 0 24px; background: var(--text); color: var(--ground); font-weight: 700; font-size: 16px; }
	.btn-white.sm { min-height: 36px; padding: 0 12px; font-size: 14px; }
	.btn-line { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 12px; border: 1px solid var(--text); font-weight: 600; font-size: 14px; }
	.btn-line.sm { min-height: 32px; padding: 0 10px; font-size: 13px; }
	.btn-text { display: inline-flex; align-items: center; gap: 5px; min-height: 40px; font-weight: 600; font-size: 14px; text-decoration: underline; text-underline-offset: 4px; text-decoration-color: var(--text-3); }

	.photo { display: inline-grid; place-items: center; flex-shrink: 0; background: hsl(var(--h) 22% 30%); color: hsl(var(--h) 30% 90%); }

	/* home */
	.search { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 16px; border: 1px solid var(--line); background: var(--ground-2); color: var(--text-2); }
	.search span { flex: 1; }
	.search kbd { font: inherit; font-size: 12px; border: 1px solid var(--text-3); padding: 0 6px; color: var(--text-3); }
	.pair { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid var(--line); }
	.cell { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 16px; text-align: left; }
	.cell + .cell { border-left: 1px solid var(--line); }
	.frac { display: inline-flex; align-items: flex-end; gap: 6px; }
	.p-title { margin-top: 12px; font-weight: 600; line-height: 1.2; }
	.p-sub { color: var(--text-2); font-size: 13px; line-height: 1.3; }
	.shortcuts { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid var(--line); }
	.sc { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 16px 12px; min-height: 96px; font-weight: 600; font-size: 14px; line-height: 1.2; text-align: left; }
	.sc + .sc { border-left: 1px solid var(--line); }
	.sc em { font-style: normal; font-size: 10.5px; color: var(--text-2); white-space: nowrap; }
	.list { border-top: 1px solid var(--line); }
	.row { display: flex; align-items: center; gap: 16px; padding: 8px 0; border-bottom: 1px solid var(--line); }
	.row.fresh { animation: snap 380ms cubic-bezier(0.16, 1, 0.3, 1); }
	@keyframes snap { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
	.row.undone { opacity: 0.45; }
	.row.undone .r-name { text-decoration: line-through; }
	.r-text { flex: 1; min-width: 0; }
	.r-name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.r-sub { display: flex; align-items: center; gap: 4px; color: var(--text-2); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.r-tag.auto { color: var(--text-3); }
	.places { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid var(--line); }
	.place { display: flex; flex-direction: column; align-items: flex-start; padding: 10px 12px; min-height: 64px; font-size: 12px; color: var(--text-2); text-align: left; }
	.place + .place { border-left: 1px solid var(--line); }
	.place b { color: var(--text); font-size: 14px; font-weight: 600; }

	/* item */
	.hero { display: flex; align-items: flex-end; gap: 16px; }
	.tagnum { display: flex; flex-direction: column; gap: 8px; padding-bottom: 2px; }
	.tn-label { font-size: 12px; color: var(--text-2); }
	.name { margin: 16px 0 0; font-size: 30px; line-height: 1.05; font-weight: 700; letter-spacing: -0.035em; }
	.gone .name { color: var(--text-3); }
	.path { display: flex; align-items: center; flex-wrap: wrap; gap: 3px; margin-top: 8px; color: var(--text-2); font-size: 14px; }
	.path a { color: var(--text); text-decoration: underline; text-decoration-color: var(--text-3); text-underline-offset: 3px; }
	.state { display: inline-block; margin-top: 12px; padding: 4px 10px; font-size: 13px; font-weight: 700; border: 1px solid; }
	.state.lent { color: var(--lend); }
	.state.overdue { background: var(--verm); border-color: var(--verm); color: var(--text); }
	.state.gone { color: var(--text-2); border-style: dashed; }
	.strip { display: flex; gap: 8px; margin-top: 16px; }
	.add-photo { display: grid; place-items: center; width: 40px; height: 40px; border: 1px dashed var(--text-3); color: var(--text-2); }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
	.chip { min-height: 40px; padding: 0 16px; border: 1px solid var(--line); background: var(--ground-2); font-weight: 600; font-size: 14px; }
	.chip.faint { display: inline-flex; align-items: center; gap: 6px; border-style: dashed; color: var(--text-2); font-weight: 500; }
	.status { display: flex; flex-direction: column; gap: 16px; margin-top: 16px; padding: 16px; border: 1px solid var(--line); background: var(--ground-2); }
	.status.overdue { border-color: var(--verm); }
	.status p { margin: 0; font-size: 16px; }
	.late-t { color: var(--verm); font-weight: 700; }
	.look { padding: 16px; border: 1px solid var(--line); }
	.look p { margin: 0 0 8px; }
	.look-act { display: flex; gap: 16px; align-items: center; }
	.kv { display: grid; grid-template-columns: 120px 1fr auto; align-items: center; gap: 8px; min-height: 48px; border-bottom: 1px solid var(--line); }
	.kv > span:first-child { color: var(--text-2); font-size: 13px; }
	.kv b { font-weight: 600; }
	.tags { display: flex; gap: 8px; flex-wrap: wrap; }
	.tags em { font-style: normal; font-size: 13px; padding: 1px 8px; border: 1px solid var(--line); }
	.adds { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
	.adds button { min-height: 32px; padding: 0 12px; border: 1px dashed var(--text-3); font-size: 13px; color: var(--text-2); }
	.danger { margin-top: 48px; min-height: 44px; color: var(--verm); font-weight: 700; }

	/* move */
	.taskbar { display: flex; align-items: center; justify-content: space-between; padding: 8px 16px; background: var(--text); color: var(--ground); font-weight: 700; font-size: 14px; border-top: 1px solid var(--ground); }
	.taskbar button { min-height: 32px; padding: 0 12px; border: 1px solid var(--ground); }
	.dest { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; padding: 16px; border: 2px solid var(--text); text-align: left; }
	.dest-lead { color: var(--text-2); font-size: 14px; }
	.dest-path { font-size: 28px; font-weight: 700; letter-spacing: -0.035em; line-height: 1.1; }
	.dest-hint { color: var(--text-3); font-size: 12px; margin-top: 4px; }
	.camrow { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 48px; margin-top: 8px; padding: 0 16px; border: 1px dashed var(--text-3); color: var(--text-2); font-size: 14px; }
	.tally { display: flex; align-items: flex-end; gap: 12px; margin: 32px 0 12px; }
	.tally-l { flex: 1; color: var(--text-2); font-size: 14px; }
	:global(.grd .spin) { animation: spin 0.9s linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
	.toast { position: absolute; left: 12px; right: 12px; bottom: 88px; display: flex; align-items: center; gap: 10px; padding: 12px 16px; background: var(--text); color: var(--ground); font-size: 13px; font-weight: 600; box-shadow: 0 10px 24px rgba(0, 0, 0, 0.45); }
	.toast span { flex: 1; }
	.toast button { font-weight: 800; text-decoration: underline; text-underline-offset: 3px; }

	/* scan */
	.camera { display: flex; flex-direction: column; height: 100%; background: #0a0f33; }
	.cam-top { display: flex; align-items: center; gap: 22px; padding: 16px 20px; }
	.cam-top .ble { flex: 1; color: var(--text); font-weight: 600; }
	.scene { position: relative; flex: 1; overflow: hidden; background: #191917; }
	.box-edge { position: absolute; left: -10%; right: -10%; top: 30%; bottom: 18%; background: #4c3e2c; transform: rotate(-4deg); }
	.sticker { position: absolute; left: 50%; top: 48%; display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: #efece4; color: #101a5c; transform: translate(-50%, -50%) rotate(-4deg); font-size: 15px; line-height: 1.05; }
	.finder { position: absolute; left: 50%; top: 48%; width: 224px; height: 152px; transform: translate(-50%, -50%); }
	.c { position: absolute; width: 32px; height: 32px; border: 0 solid var(--text); }
	.tl { left: 0; top: 0; border-left-width: 8px; border-top-width: 8px; }
	.tr { right: 0; top: 0; border-right-width: 8px; border-top-width: 8px; }
	.bl { left: 0; bottom: 0; border-left-width: 8px; border-bottom-width: 8px; }
	.br { right: 0; bottom: 0; border-right-width: 8px; border-bottom-width: 8px; }
	.finder.read .c { border-color: var(--ok); }
	.cam-bottom { padding: 16px 16px 32px; min-height: 128px; background: var(--ground); }
	.readout { display: flex; flex-direction: column; gap: 12px; }
	.ro-line { display: flex; align-items: center; gap: 12px; }
	.cam-hint { margin: 0; text-align: center; color: var(--text-2); }
	.cam-hint.fail { color: var(--verm); font-weight: 700; }

	.flash { position: absolute; inset: 0; z-index: 20; pointer-events: none; animation: frame 700ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
	.flash.ok { box-shadow: inset 0 0 0 8px var(--ok); }
	.flash.fail { box-shadow: inset 0 0 0 8px var(--verm); animation-name: frame-fail; }
	@keyframes frame { from { opacity: 1; } to { opacity: 0; } }
	@keyframes frame-fail { 0%, 30%, 60% { opacity: 1; } 15%, 45% { opacity: 0.2; } 100% { opacity: 0; } }
	@media (prefers-reduced-motion: reduce) {
		.row.fresh { animation: none; }
		.flash { animation-duration: 1ms; }
	}
</style>
