<script lang="ts">
	/**
	 * PROTOTYPE variant A, "Assembly sheet" (dark): a flat-pack instruction manual inverted onto warm black.
	 * Ink lines instead of filled cards, heavy expanded numerals and ×n callouts, line style as state
	 * (solid = here, dashed = lent, dotted = gone), a circled detail callout that draws itself on each scan.
	 */
	import {
		House, Search, ScanLine, ListChecks, Ellipsis, Bluetooth, Plus, ChevronLeft, ChevronRight, MapPin,
		Printer, Layers, Truck, Undo2, Sparkles, Camera, Flashlight, X, Loader, Handshake, Archive, GitCompare
	} from 'lucide-svelte';
	import { ps, ITEMS, item, NEXT_TAG, DEST, type Screen } from './state.svelte';
	import DataMatrix from './DataMatrix.svelte';

	let { screen }: { screen: Screen } = $props();
	const drill = item('drill');
	const st = $derived(ps.itemState);
	const lentish = $derived(st === 'lent' || st === 'overdue');
	const moved = $derived(ps.log.filter((r) => r.status === 'done' && r.note !== 'already here').length);
	const SW = 2.25;
</script>

{#snippet photo(it: (typeof ITEMS)[number], size: number, ghost = false)}
	{@const Icon = it.icon}
	<span class="photo" class:ghost style="width:{size}px;height:{size}px;--h:{it.hue}">
		<Icon size={Math.round(size * 0.5)} strokeWidth={1.75} />
	</span>
{/snippet}

{#snippet header(title: string, back = false)}
	<header class="hdr">
		{#if back}<button class="icon-btn" aria-label="Back"><ChevronLeft size={24} strokeWidth={SW} /></button>{/if}
		<h1>{title}</h1>
		<span class="ble" title="BLE scanner connected"><Bluetooth size={18} strokeWidth={SW} /><i></i></span>
		{#if !back}<button class="btn-line sm"><Plus size={16} strokeWidth={2.5} /> Add</button>{/if}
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
	<div class="plate">
		{@render photo(it, 44)}
		<div class="pl-text">
			<div class="pl-name">{it.name}{#if it.qty}<span class="times">×{it.qty}</span>{/if}</div>
			<div class="pl-sub">{sub}</div>
		</div>
		<span class="mono pl-tag" class:auto={it.tag.startsWith('999')}>{it.tag}</span>
	</div>
{/snippet}

<div class="asm" class:task={screen === 'move'} class:flash-ok={ps.flash === 'ok'} class:flash-fail={ps.flash === 'fail'}>
	{#key ps.flashKey}{#if ps.flash}<div class="flash {ps.flash}"></div>{/if}{/key}

	{#if screen === 'home'}
		{@render header('Home')}
		<main>
			<label class="search"><Search size={18} strokeWidth={SW} /><span>Search everything</span><kbd>/</kbd></label>

			<section>
				<h2>Needs attention</h2>
				<div class="pair">
					<button class="panel">
						<span class="big">12</span>
						<span class="p-title">to fix in Cleanup</span>
						<span class="p-sub">Basement 5 · Office 4 · 3 more</span>
					</button>
					<button class="panel dash-alert">
						<span class="big alert">1<small>/3</small></span>
						<span class="p-title">loan overdue</span>
						<span class="p-sub">Drill · Jonas · 19 days</span>
					</button>
				</div>
			</section>

			<section>
				<h2>Shortcuts</h2>
				<div class="shortcuts">
					<button class="sc"><Truck size={22} strokeWidth={SW} /><span>Move things</span></button>
					<button class="sc"><Layers size={22} strokeWidth={SW} /><span>Scan a shelf</span></button>
					<button class="sc"><Printer size={22} strokeWidth={SW} /><span>Print tags</span><em class="mono">next {NEXT_TAG}</em></button>
				</div>
			</section>

			<section>
				<h2>Recently added</h2>
				{@render row(item('hdmi'), 'Office › Cable box')}
				{@render row(item('tent'), 'Basement › Shelf B › Top')}
				{@render row(item('phones'), 'Office › Desk drawer')}
			</section>

			<section>
				<h2>Recent places</h2>
				<div class="places">
					{#each [['Basement', 'Shelf B'], ['Office', 'Cable box'], ['Garage', 'Wall rack']] as p (p.join())}
						<button class="place"><MapPin size={15} strokeWidth={SW} />{p[0]} <ChevronRight size={13} /> <b>{p[1]}</b></button>
					{/each}
				</div>
			</section>
		</main>
		{@render tabs('home')}
	{:else if screen === 'item'}
		{@render header('Item', true)}
		<main>
			<div class="itemcard state-{st}">
				<div class="hero">{@render photo(drill, 132, st === 'gone')}</div>
				<h2 class="name">{drill.name}</h2>
				<div class="path">
					<a href="#loc">Home</a><ChevronRight size={14} /><a href="#loc">Basement</a><ChevronRight size={14} /><a href="#loc">Workbench</a>
				</div>
				{#if st !== 'home'}
					<span class="pill {st}">
						{#if st === 'gone'}<Archive size={14} strokeWidth={SW} /> Gone · sold{:else}<Handshake size={14} strokeWidth={SW} /> Lent out{st === 'overdue' ? ' · 19 days overdue' : ''}{/if}
					</span>
				{/if}
				<div class="strip">
					{@render photo(drill, 40, st === 'gone')}{@render photo(item('wrench'), 40, st === 'gone')}
					<button class="add-photo" aria-label="Add photo"><Camera size={18} strokeWidth={SW} /></button>
				</div>
			</div>

			<div class="chips">
				<button class="chip">Move</button>
				{#if !lentish}<button class="chip">Lend…</button>{/if}
				{#if st !== 'gone'}<button class="chip">Gone…</button>{/if}
				<button class="chip ghost-chip"><Sparkles size={14} strokeWidth={SW} /> Fill empty fields from photos</button>
			</div>

			{#if lentish}
				<div class="status {st}">
					<p>With <b>Jonas</b> since 12 Nov · due back 1 Dec{#if st === 'overdue'}<span class="late"> · 19 days overdue</span>{/if}</p>
					<button class="btn-ink">Returned</button>
				</div>
			{:else if st === 'gone'}
				<div class="status gone">
					<p>Sold, 19 Dec 2026</p>
					<button class="btn-ink">Not gone after all</button>
				</div>
			{/if}

			{#if st !== 'gone'}
				<section>
					<h2>Needs a look <span class="times">×1</span></h2>
					<div class="look">
						<span class="callout-num">!</span>
						<div class="look-body">
							<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
							<div class="look-act">
								<button class="btn-line sm"><GitCompare size={15} strokeWidth={SW} /> Compare</button>
								<button class="btn-text">Not a duplicate</button>
							</div>
						</div>
					</div>
				</section>
			{/if}

			<section>
				<h2>Details</h2>
				<div class="kv"><span>Asset tag</span><b class="mono">{drill.tag}</b><button class="btn-text">Reprint</button></div>
				<div class="kv"><span>Tags</span><span class="tags"><em>Tools</em><em>Power tools</em></span></div>
				<div class="kv"><span>Manufacturer</span><b>Bosch</b></div>
				<div class="kv"><span>Model</span><b>GSR 18V-55</b></div>
				<div class="kv"><span>Purchased from</span><b>Hornbach</b></div>
				<div class="adds"><button>+ Serial</button><button>+ Price</button><button>+ Notes</button><button>+ Barcode</button></div>
			</section>
			<button class="danger">Delete item</button>
		</main>
	{:else if screen === 'move'}
		{@render header('Move things', true)}
		<div class="taskbar"><span>Moving: scans go to this task</span><button>Done</button></div>
		<main>
			<button class="dest">
				<span class="dest-lead">Scanned items go to</span>
				<span class="dest-path"><MapPin size={24} strokeWidth={2.5} />{DEST.slice(1).join(' › ')}</span>
				<span class="dest-hint">Scan another location to switch · tap to change</span>
			</button>
			<button class="camrow"><Camera size={18} strokeWidth={SW} /> Camera off · BLE scanner only</button>
			<div class="tally">
				<span class="big">×{moved}</span><span class="tally-l">moved this session</span>
				<button class="btn-text"><Undo2 size={15} strokeWidth={SW} /> Undo last</button>
			</div>
			<div class="log">
				{#each ps.log as r (r.id)}
					<div class="logrow" class:undone={r.status === 'undone'}>
						<span class="thumb-wrap">
							{@render photo(r.item, 44)}
							{#if r.fresh}
								<svg class="ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" /></svg>
							{/if}
						</span>
						<div class="pl-text">
							<div class="pl-name">{r.item.name}</div>
							<div class="pl-sub">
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
				<div class="sticker"><DataMatrix code="a1044" size={54} color="#141412" /><span class="mono">001<br /><u>044</u></span></div>
				<div class="finder" class:read={!!ps.scanRead}>
					<i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i>
				</div>
				{#if ps.scanRead}
					{#key ps.flashKey}
						<svg class="leader" viewBox="0 0 390 520" aria-hidden="true">
							<circle cx="195" cy="250" r="92" />
							<path d="M195 342 L195 470" />
						</svg>
					{/key}
				{/if}
			</div>
			<div class="cam-bottom">
				{#if ps.scanRead}
					<div class="readout">
						{@render photo(ps.scanRead, 48)}
						<div class="pl-text"><div class="pl-name">{ps.scanRead.name}</div><div class="pl-sub"><span class="mono">{ps.scanRead.tag}</span> · opening item…</div></div>
					</div>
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
	.asm {
		--paper: #141412;
		--paper-2: #1d1c19;
		--ink: #f1eee6;
		--ink-2: #bdb8ac;
		--ink-3: #8c877c;
		--rule: #3b3933;
		--lend: #f2b54a;
		--alert: #ff6f5e;
		--ok: #6fd49b;
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		overflow: hidden;
		background: var(--paper);
		color: var(--ink);
		font-family: 'Archivo', system-ui, sans-serif;
		font-size: 15px;
		line-height: 1.45;
		font-variant-numeric: tabular-nums;
	}
	.asm ::selection { background: var(--ink); color: var(--paper); }
	.asm.task { box-shadow: inset 0 0 0 3px var(--lend); }
	.mono { font-family: 'Red Hat Mono', ui-monospace, monospace; font-weight: 500; letter-spacing: 0.02em; }
	button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
	button:focus-visible, a:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }

	/* header + tabs */
	.hdr { display: flex; align-items: center; gap: 10px; padding: 18px 16px 12px; border-bottom: 2px solid var(--ink); }
	.hdr h1 { flex: 1; margin: 0; font-size: 24px; font-weight: 800; font-stretch: 125%; letter-spacing: -0.01em; line-height: 1.1; }
	.icon-btn { display: grid; place-items: center; min-width: 44px; min-height: 44px; margin: -8px; }
	.ble { position: relative; display: inline-flex; align-items: center; gap: 6px; color: var(--ink-2); font-size: 13px; }
	.ble i { position: absolute; right: -3px; top: -2px; width: 7px; height: 7px; border-radius: 50%; background: var(--ok); }
	main { flex: 1; overflow-y: auto; padding: 16px 16px 28px; scrollbar-width: thin; scrollbar-color: var(--rule) transparent; }
	.tabs { display: grid; grid-template-columns: repeat(5, 1fr); align-items: end; border-top: 2px solid var(--ink); padding: 6px 4px 10px; background: var(--paper); }
	.tabs button { display: flex; flex-direction: column; align-items: center; gap: 2px; min-height: 48px; justify-content: center; font-size: 11px; font-weight: 600; color: var(--ink-3); }
	.tabs button.on { color: var(--ink); }
	.tabs button.on span { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; }
	.tabs .disc { display: grid; place-items: center; width: 62px; height: 62px; margin-top: -30px; border-radius: 50%; background: var(--ink); color: var(--paper); box-shadow: 0 0 0 5px var(--paper), 0 6px 14px rgba(0, 0, 0, 0.5); }
	.badge-wrap { position: relative; display: inline-flex; }
	.count { position: absolute; top: -7px; right: -14px; min-width: 20px; padding: 0 4px; border: 2px solid var(--ink); border-radius: 10px; background: var(--paper); color: var(--ink); font-size: 11px; line-height: 15px; font-weight: 800; }
	.dot { position: absolute; top: -2px; right: -4px; width: 9px; height: 9px; border-radius: 50%; background: var(--alert); }

	/* type + generic */
	section { margin-top: 26px; }
	h2 { display: flex; align-items: baseline; gap: 8px; margin: 0 0 10px; font-size: 16px; font-weight: 800; font-stretch: 125%; letter-spacing: 0; }
	.big { font-size: 52px; line-height: 0.9; font-weight: 900; font-stretch: 125%; letter-spacing: -0.03em; }
	.big small { font-size: 24px; font-weight: 700; color: var(--ink-2); letter-spacing: 0; }
	.big.alert { color: var(--alert); }
	.times { font-weight: 900; font-stretch: 125%; color: var(--ink); font-size: 0.95em; margin-left: 6px; }
	.btn-line { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 14px; border: 2px solid var(--ink); border-radius: 999px; font-weight: 700; }
	.btn-line.sm { min-height: 34px; padding: 0 11px; font-size: 13px; }
	.btn-line:active { background: var(--ink); color: var(--paper); }
	.btn-ink { min-height: 52px; padding: 0 22px; border-radius: 999px; background: var(--ink); color: var(--paper); font-weight: 800; font-size: 16px; }
	.btn-text { display: inline-flex; align-items: center; gap: 5px; min-height: 40px; color: var(--ink); font-weight: 700; text-decoration: underline; text-decoration-thickness: 1.5px; text-underline-offset: 4px; font-size: 14px; }

	.photo { display: inline-grid; place-items: center; flex-shrink: 0; border-radius: 6px; background: hsl(var(--h) 14% 24%); color: hsl(var(--h) 30% 86%); }
	.photo.ghost { background: transparent; border: 2px dotted var(--ink-3); color: var(--ink-3); }

	/* home */
	.search { display: flex; align-items: center; gap: 10px; min-height: 50px; padding: 0 14px; border: 2px solid var(--ink); border-radius: 999px; color: var(--ink-2); }
	.search span { flex: 1; }
	.search kbd { font: inherit; font-size: 12px; border: 1.5px solid var(--ink-3); border-radius: 5px; padding: 0 6px; color: var(--ink-3); }
	.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.panel { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 14px; border: 2px solid var(--ink); border-radius: 10px; text-align: left; }
	.panel.dash-alert { border-style: dashed; border-color: var(--alert); }
	.p-title { font-weight: 700; line-height: 1.2; margin-top: 4px; }
	.p-sub { color: var(--ink-2); font-size: 13px; line-height: 1.3; }
	.shortcuts { display: grid; grid-template-columns: repeat(3, 1fr); border: 2px solid var(--ink); border-radius: 10px; }
	.sc { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 12px; min-height: 92px; font-weight: 700; font-size: 14px; line-height: 1.2; text-align: left; }
	.sc + .sc { border-left: 2px solid var(--ink); }
	.sc em { font-style: normal; font-size: 11px; color: var(--ink-2); font-weight: 500; }
	.plate { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1.5px solid var(--rule); }
	.pl-text { flex: 1; min-width: 0; }
	.pl-name { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.pl-sub { display: flex; align-items: center; gap: 4px; color: var(--ink-2); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.pl-tag { font-size: 13px; color: var(--ink); }
	.pl-tag.auto { color: var(--ink-3); }
	.places { display: flex; flex-wrap: wrap; gap: 8px; }
	.place { display: inline-flex; align-items: center; gap: 4px; min-height: 40px; padding: 0 12px; border: 2px solid var(--ink); border-radius: 999px; font-size: 13px; color: var(--ink-2); }
	.place b { color: var(--ink); }

	/* item */
	.itemcard { padding: 14px; border: 2px solid var(--ink); border-radius: 12px; }
	.itemcard.state-lent { border-style: dashed; border-color: var(--lend); }
	.itemcard.state-overdue { border-style: dashed; border-color: var(--alert); }
	.itemcard.state-gone { border-style: dotted; border-color: var(--ink-3); }
	.hero { display: flex; justify-content: center; padding: 6px 0 12px; }
	.name { margin: 0; font-size: 26px; line-height: 1.1; font-weight: 800; font-stretch: 125%; letter-spacing: -0.015em; }
	.state-gone .name { color: var(--ink-2); }
	.path { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; margin-top: 8px; color: var(--ink-2); font-size: 14px; }
	.path a { color: var(--ink); text-decoration: underline; text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
	.pill { display: inline-flex; align-items: center; gap: 6px; margin-top: 10px; padding: 4px 10px; border: 2px dashed; border-radius: 999px; font-size: 13px; font-weight: 700; }
	.pill.lent { color: var(--lend); }
	.pill.overdue { color: var(--alert); }
	.pill.gone { color: var(--ink-2); border-style: dotted; }
	.strip { display: flex; gap: 8px; margin-top: 14px; }
	.add-photo { display: grid; place-items: center; width: 40px; height: 40px; border: 2px dashed var(--ink-3); border-radius: 6px; color: var(--ink-2); }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
	.chip { min-height: 36px; padding: 0 14px; border: 2px solid var(--ink); border-radius: 999px; font-weight: 700; font-size: 14px; }
	.ghost-chip { display: inline-flex; align-items: center; gap: 6px; border-style: dashed; border-color: var(--ink-3); color: var(--ink-2); font-weight: 600; }
	.status { display: flex; flex-direction: column; gap: 12px; margin-top: 16px; padding: 14px; border-radius: 12px; }
	.status.lent { background: color-mix(in oklab, var(--lend) 14%, var(--paper)); }
	.status.overdue { background: color-mix(in oklab, var(--alert) 14%, var(--paper)); }
	.status.gone { background: var(--paper-2); }
	.status p { margin: 0; font-size: 16px; }
	.late { color: var(--alert); font-weight: 700; }
	.look { display: flex; gap: 12px; align-items: flex-start; }
	.callout-num { display: grid; place-items: center; flex-shrink: 0; width: 34px; height: 34px; border: 2.5px solid var(--ink); border-radius: 50%; font-weight: 900; font-stretch: 125%; }
	.look-body p { margin: 4px 0 6px; }
	.look-act { display: flex; gap: 14px; align-items: center; }
	.kv { display: grid; grid-template-columns: 118px 1fr auto; align-items: center; gap: 8px; min-height: 46px; border-bottom: 1.5px solid var(--rule); }
	.kv > span:first-child { color: var(--ink-2); font-size: 13px; }
	.tags { display: flex; gap: 6px; flex-wrap: wrap; }
	.tags em { font-style: normal; font-size: 13px; font-weight: 600; padding: 2px 10px; border: 1.5px solid var(--ink-2); border-radius: 999px; }
	.adds { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
	.adds button { min-height: 34px; padding: 0 12px; border: 2px dashed var(--ink-3); border-radius: 999px; font-size: 13px; color: var(--ink-2); font-weight: 600; }
	.danger { margin-top: 26px; min-height: 44px; color: var(--alert); font-weight: 700; text-decoration: underline; text-underline-offset: 4px; }

	/* move */
	.taskbar { display: flex; align-items: center; justify-content: space-between; padding: 8px 16px; background: var(--lend); color: var(--paper); font-weight: 800; font-size: 14px; }
	.taskbar button { min-height: 32px; padding: 0 12px; border: 2px solid var(--paper); border-radius: 999px; }
	.dest { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; padding: 16px; border: 2.5px solid var(--ink); border-radius: 12px; text-align: left; }
	.dest-lead { color: var(--ink-2); font-size: 14px; }
	.dest-path { display: flex; align-items: center; gap: 8px; font-size: 22px; font-weight: 800; font-stretch: 125%; line-height: 1.1; }
	.dest-hint { color: var(--ink-3); font-size: 12px; margin-top: 4px; }
	.camrow { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 46px; margin-top: 10px; padding: 0 14px; border: 2px dashed var(--ink-3); border-radius: 12px; color: var(--ink-2); font-size: 14px; }
	.tally { display: flex; align-items: baseline; gap: 10px; margin: 22px 0 8px; }
	.tally-l { flex: 1; color: var(--ink-2); font-size: 14px; }
	.logrow { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1.5px solid var(--rule); }
	.logrow.undone { opacity: 0.45; }
	.logrow.undone .pl-name { text-decoration: line-through; }
	.thumb-wrap { position: relative; display: inline-flex; }
	.ring { position: absolute; inset: -10px; width: 64px; height: 64px; overflow: visible; }
	.ring circle { fill: none; stroke: var(--ink); stroke-width: 2.5; stroke-dasharray: 190; stroke-dashoffset: 190; animation: draw 420ms cubic-bezier(0.16, 1, 0.3, 1) forwards; transform: rotate(-90deg); transform-origin: center; }
	@keyframes draw { to { stroke-dashoffset: 0; } }
	:global(.asm .spin) { animation: spin 0.9s linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
	.toast { position: absolute; left: 12px; right: 12px; bottom: 88px; display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 12px; background: var(--ink); color: var(--paper); font-size: 13px; font-weight: 600; box-shadow: 0 10px 24px rgba(0, 0, 0, 0.5); }
	.toast span { flex: 1; }
	.toast button { font-weight: 800; text-decoration: underline; text-underline-offset: 3px; }

	/* scan */
	.camera { display: flex; flex-direction: column; height: 100%; background: #0b0b0a; }
	.cam-top { display: flex; align-items: center; gap: 22px; padding: 16px 20px; }
	.cam-top .ble { flex: 1; color: var(--ink); font-weight: 700; }
	.scene { position: relative; flex: 1; overflow: hidden; background: radial-gradient(120% 80% at 50% 45%, #3a342b 0%, #1a1713 60%, #0b0b0a 100%); }
	.box-edge { position: absolute; left: -10%; right: -10%; top: 30%; bottom: 18%; background: linear-gradient(180deg, #8a6a43, #6d5233); transform: rotate(-4deg); filter: brightness(0.55); }
	.sticker { position: absolute; left: 50%; top: 48%; display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: #efece4; color: #141412; border-radius: 2px; transform: translate(-50%, -50%) rotate(-4deg); font-size: 15px; line-height: 1.05; }
	.finder { position: absolute; left: 50%; top: 48%; width: 220px; height: 150px; transform: translate(-50%, -50%); }
	.c { position: absolute; width: 28px; height: 28px; border: 0 solid var(--ink); }
	.tl { left: 0; top: 0; border-left-width: 4px; border-top-width: 4px; }
	.tr { right: 0; top: 0; border-right-width: 4px; border-top-width: 4px; }
	.bl { left: 0; bottom: 0; border-left-width: 4px; border-bottom-width: 4px; }
	.br { right: 0; bottom: 0; border-right-width: 4px; border-bottom-width: 4px; }
	.finder.read .c { border-color: var(--ok); }
	.leader { position: absolute; inset: 0; width: 100%; height: 100%; }
	.leader circle, .leader path { fill: none; stroke: var(--ok); stroke-width: 3; stroke-linecap: round; }
	.leader circle { stroke-dasharray: 580; stroke-dashoffset: 580; animation: draw 380ms cubic-bezier(0.16, 1, 0.3, 1) forwards; transform: rotate(-90deg); transform-origin: 195px 250px; }
	.leader path { stroke-dasharray: 130; stroke-dashoffset: 130; animation: draw 240ms 300ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
	.cam-bottom { padding: 18px 16px 30px; min-height: 110px; }
	.readout { display: flex; align-items: center; gap: 12px; padding: 12px; border: 2.5px solid var(--ok); border-radius: 12px; }
	.cam-hint { margin: 0; text-align: center; color: var(--ink-2); }
	.cam-hint.fail { color: var(--alert); font-weight: 700; }

	/* scan feedback: a thick frame that closes in and fades */
	.flash { position: absolute; inset: 0; z-index: 20; pointer-events: none; animation: frame 700ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
	.flash.ok { box-shadow: inset 0 0 0 10px var(--ok); }
	.flash.fail { box-shadow: inset 0 0 0 10px var(--alert); animation-name: frame-fail; }
	@keyframes frame { from { opacity: 1; } to { opacity: 0; } }
	@keyframes frame-fail { 0%, 30%, 60% { opacity: 1; } 15%, 45% { opacity: 0.2; } 100% { opacity: 0; } }
	@media (prefers-reduced-motion: reduce) {
		.ring circle, .leader circle, .leader path { animation: none; stroke-dashoffset: 0; }
		.flash { animation-duration: 1ms; }
	}
</style>
