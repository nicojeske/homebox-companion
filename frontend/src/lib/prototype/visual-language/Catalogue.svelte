<script lang="ts">
	/**
	 * PROTOTYPE variant C, "Card catalogue" (dark): a library card catalogue at night. Oak-black drawer,
	 * dark card stock with the red top rule and the rod hole, typed entries, the asset tag as the call number.
	 * Locations are tab dividers. Lending is a due-date rubber stamp, gone is stamped WITHDRAWN.
	 * Scans pull the card up out of the drawer. Lists carry guide words. Flat colour, no gradients.
	 */
	import {
		House, Search, ScanLine, ListChecks, Ellipsis, Bluetooth, Plus, ChevronLeft, ChevronRight,
		Printer, Layers, Truck, Undo2, Sparkles, Camera, Flashlight, X, Loader, GitCompare
	} from 'lucide-svelte';
	import { ps, ITEMS, item, NEXT_TAG, type Screen } from './state.svelte';
	import DataMatrix from './DataMatrix.svelte';

	let { screen, flavor = 'night' }: { screen: Screen; flavor?: 'night' | 'cream' | 'quiet' | 'reading' } = $props();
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

{#snippet header(title: string, back = false)}
	<header class="hdr">
		{#if back}<button class="icon-btn" aria-label="Back"><ChevronLeft size={24} strokeWidth={SW} /></button>{/if}
		<h1>{title}</h1>
		<span class="ble" title="BLE scanner connected"><Bluetooth size={18} strokeWidth={SW} /><i></i></span>
		{#if !back}<button class="btn-brass sm"><Plus size={16} strokeWidth={2.75} /> Add</button>{/if}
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

{#snippet entry(it: (typeof ITEMS)[number], sub: string)}
	<div class="entry">
		{@render photo(it, 42)}
		<div class="e-text">
			<div class="e-name">{it.name}{#if it.qty}<span class="qty">{it.qty} pcs</span>{/if}</div>
			<div class="e-sub">{sub}</div>
		</div>
		<span class="callno" class:auto={it.tag.startsWith('999')}>{it.tag}</span>
	</div>
{/snippet}

<div class="cat {flavor}" class:task={screen === 'move'}>
	{#key ps.flashKey}{#if ps.flash}<div class="flash {ps.flash}"></div>{/if}{/key}

	{#if screen === 'home'}
		{@render header('Home')}
		<main>
			<label class="search"><Search size={18} strokeWidth={SW} /><span>Search the catalogue</span><kbd>/</kbd></label>

			<h2>Needs attention</h2>
			<div class="pair">
				<button class="icard">
					<span class="c-title">Cleanup</span>
					<span class="num">12</span>
					<span class="c-sub">to fix · Basement 5 · Office 4 · 3 more</span>
				</button>
				<button class="icard">
					<span class="c-title">Loans</span>
					<span class="num late">1 <small>of 3</small></span>
					<span class="c-sub">overdue · Drill · Jonas · 19 days</span>
					<span class="mini-stamp">Overdue</span>
				</button>
			</div>

			<h2>Shortcuts</h2>
			<div class="dividers">
				<button class="divider"><span class="tab"><Truck size={14} strokeWidth={SW} /> Move</span><span class="d-body">Move things</span></button>
				<button class="divider"><span class="tab"><Layers size={14} strokeWidth={SW} /> Shelf</span><span class="d-body">Scan a shelf</span></button>
				<button class="divider"><span class="tab"><Printer size={14} strokeWidth={SW} /> Print</span><span class="d-body">Print tags <em>next {NEXT_TAG}</em></span></button>
			</div>

			<h2 class="guide">Recently added <span>Cable box — Desk drawer</span></h2>
			<div class="drawer">
				{@render entry(item('hdmi'), 'Office › Cable box')}
				{@render entry(item('tent'), 'Basement › Shelf B › Top')}
				{@render entry(item('phones'), 'Office › Desk drawer')}
			</div>

			<h2>Recent places</h2>
			<div class="places">
				{#each [['Basement', 'Shelf B'], ['Office', 'Cable box'], ['Garage', 'Wall rack']] as p (p.join())}
					<button class="place-tab"><span>{p[0]}</span><b>{p[1]}</b></button>
				{/each}
			</div>
		</main>
		{@render tabs('home')}
	{:else if screen === 'item'}
		{@render header('Item', true)}
		<main>
			<article class="bigcard" class:withdrawn={st === 'gone'}>
				<div class="bc-head"><span class="callno lg">{drill.tag}</span><span class="bc-kind">Tools · Power tools</span></div>
				<div class="bc-main">
					<div>
						<h2 class="name">{drill.name}</h2>
						<div class="path"><a href="#loc">Home</a><ChevronRight size={13} /><a href="#loc">Basement</a><ChevronRight size={13} /><a href="#loc">Workbench</a></div>
					</div>
					{@render photo(drill, 84)}
				</div>
				<div class="lines">
					<div class="ln"><span>Manufacturer</span><b>Bosch</b></div>
					<div class="ln"><span>Model</span><b>GSR 18V-55</b></div>
					<div class="ln"><span>Purchased from</span><b>Hornbach</b></div>
				</div>
				<div class="strip">{@render photo(drill, 36)}{@render photo(item('wrench'), 36)}<button class="add-photo" aria-label="Add photo"><Camera size={16} strokeWidth={SW} /></button></div>
				<span class="rod" aria-hidden="true"></span>
				{#if st === 'lent'}<span class="stamp due">Due 1 Dec 2026</span>{/if}
				{#if st === 'overdue'}<span class="stamp late">Overdue · 19 days</span>{/if}
				{#if st === 'gone'}<span class="stamp gone">Withdrawn · sold</span>{/if}
			</article>

			<div class="chips">
				<button class="chip">Move</button>
				{#if !lentish}<button class="chip">Lend…</button>{/if}
				{#if st !== 'gone'}<button class="chip">Gone…</button>{/if}
				<button class="chip faint"><Sparkles size={14} strokeWidth={SW} /> Fill empty fields from photos</button>
			</div>

			{#if lentish}
				<div class="slip {st}">
					<p>With <b>Jonas</b> since 12 Nov · due back 1 Dec{#if st === 'overdue'}<span class="late-t"> · 19 days overdue</span>{/if}</p>
					<button class="btn-brass">Returned</button>
				</div>
			{:else if st === 'gone'}
				<div class="slip gone">
					<p>Sold, 19 Dec 2026</p>
					<button class="btn-brass">Not gone after all</button>
				</div>
			{/if}

			{#if st !== 'gone'}
				<h2>Needs a look · 1</h2>
				<div class="note">
					<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
					<div class="note-act">
						<button class="btn-line"><GitCompare size={15} strokeWidth={SW} /> Compare</button>
						<button class="btn-text">Not a duplicate</button>
					</div>
				</div>
			{/if}

			<h2>Details</h2>
			<div class="drawer">
				<div class="kv"><span>Asset tag</span><b class="typed">{drill.tag}</b><button class="btn-text">Reprint</button></div>
				<div class="kv"><span>Tags</span><span class="tags"><em>Tools</em><em>Power tools</em></span></div>
			</div>
			<div class="adds"><button>+ Serial</button><button>+ Price</button><button>+ Notes</button><button>+ Barcode</button></div>
			<div class="isolated"><button class="danger">Delete item</button></div>
		</main>
	{:else if screen === 'move'}
		{@render header('Move things', true)}
		<div class="taskbar"><span>Moving: scans go to this task</span><button>Done</button></div>
		<main>
			<p class="dest-lead">Scanned items are filed behind</p>
			<button class="dest-divider">
				<span class="tab">Shelf B</span>
				<span class="dd-body"><span class="dd-path">Basement › Shelf B</span><span class="dd-hint">Scan another location to switch · tap to change</span></span>
			</button>
			<button class="camrow"><Camera size={18} strokeWidth={SW} /> Camera off · BLE scanner only</button>
			<div class="tally">
				<span class="num">{moved}</span><span class="tally-l">filed this session</span>
				<button class="btn-text"><Undo2 size={15} strokeWidth={SW} /> Undo last</button>
			</div>
			<div class="filed">
				{#each ps.log as r (r.id)}
					<div class="fcard" class:fresh={r.fresh} class:undone={r.status === 'undone'}>
						{@render photo(r.item, 40)}
						<div class="e-text">
							<div class="e-name">{r.item.name}</div>
							<div class="e-sub">
								{#if r.status === 'queued'}<Loader size={12} class="spin" /> {r.note}{:else if r.note === 'already here'}already here{:else}{r.note}{/if}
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
				<div class="sticker"><DataMatrix code="a1044" size={54} color="#15120e" /><span class="tagnum">001<br /><u>044</u></span></div>
				<div class="finder" class:read={!!ps.scanRead}><i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i></div>
				{#if ps.scanRead}
					{#key ps.flashKey}
						<article class="pulled">
							<div class="bc-head"><span class="callno lg">{ps.scanRead.tag}</span><span class="bc-kind">opening…</span></div>
							<div class="bc-main"><h2 class="name sm">{ps.scanRead.name}</h2>{@render photo(ps.scanRead, 52)}</div>
							<div class="path">{ps.scanRead.path.join(' › ')}</div>
							<span class="rod" aria-hidden="true"></span>
						</article>
					{/key}
				{/if}
			</div>
			<div class="cam-bottom">
				{#if ps.flash === 'fail' && !ps.scanRead}
					<p class="cam-hint fail">Couldn't read that. Hold steady, a hand's width away.</p>
				{:else if !ps.scanRead}
					<p class="cam-hint">Point at an asset tag, location code or product barcode</p>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.cat {
		--oak: #15120e;
		--oak-2: #1f1a14;
		--card: #2b261e;
		--card-edge: #3d3529;
		--ruled: #37322a;
		--ink: #f2ead9;
		--ink-2: #c8bca4;
		--ink-3: #978c77;
		--redrule: #c0503f;
		--brass: #d9b46c;
		--brass-d: #9c7c3f;
		--due: #f2b24a;
		--late: #ff6b57;
		--gone: #a8a090;
		--ok: #78d49e;
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		overflow: hidden;
		background: var(--oak);
		color: var(--ink);
		font-family: 'Libre Franklin', system-ui, sans-serif;
		font-size: 15px;
		line-height: 1.45;
		font-variant-numeric: tabular-nums;
	}
	.cat ::selection { background: var(--brass); color: var(--oak); }
	.cat.task { box-shadow: inset 0 0 0 3px var(--due); }
	.typed, .callno, .e-name, .name, .ln b, .tagnum, .dd-path { font-family: 'Courier Prime', ui-monospace, monospace; }
	button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
	button:focus-visible, a:focus-visible { outline: 2px solid var(--brass); outline-offset: 2px; }

	.hdr { display: flex; align-items: center; gap: 10px; padding: 16px 16px 12px; border-bottom: 1px solid var(--card-edge); }
	.hdr h1 { flex: 1; margin: 0; font-size: 23px; font-weight: 800; letter-spacing: -0.01em; line-height: 1.1; }
	.icon-btn { display: grid; place-items: center; min-width: 44px; min-height: 44px; margin: -8px; }
	.ble { position: relative; display: inline-flex; align-items: center; gap: 6px; color: var(--ink-2); font-size: 13px; }
	.ble i { position: absolute; right: -3px; top: -2px; width: 7px; height: 7px; border-radius: 50%; background: var(--ok); }
	main { flex: 1; overflow-y: auto; padding: 14px 14px 28px; scrollbar-width: thin; scrollbar-color: var(--card-edge) transparent; }
	.tabs { display: grid; grid-template-columns: repeat(5, 1fr); align-items: end; padding: 6px 4px 10px; background: var(--oak-2); border-top: 1px solid var(--card-edge); }
	.tabs button { display: flex; flex-direction: column; align-items: center; gap: 3px; min-height: 48px; justify-content: center; color: var(--ink-3); font-size: 11px; font-weight: 600; }
	.tabs button.on { color: var(--brass); }
	.tabs .disc { display: grid; place-items: center; width: 62px; height: 62px; margin-top: -30px; border-radius: 50%; background: var(--brass); color: var(--oak); box-shadow: 0 0 0 5px var(--oak-2), 0 8px 16px rgba(0, 0, 0, 0.55); }
	.badge-wrap { position: relative; display: inline-flex; }
	.count { position: absolute; top: -7px; right: -15px; min-width: 20px; padding: 0 5px; border-radius: 3px; background: var(--ink); color: var(--oak); font-size: 11px; line-height: 17px; font-weight: 800; }
	.dot { position: absolute; top: -2px; right: -4px; width: 9px; height: 9px; border-radius: 50%; background: var(--late); }

	h2 { margin: 24px 2px 8px; font-size: 15px; font-weight: 800; color: var(--ink); }
	h2.guide { display: flex; justify-content: space-between; align-items: baseline; }
	h2.guide span { font-family: 'Courier Prime', monospace; font-size: 12px; font-weight: 400; color: var(--ink-3); }
	.num { font-size: 46px; line-height: 0.95; font-weight: 800; letter-spacing: -0.03em; }
	.num small { font-size: 20px; font-weight: 600; color: var(--ink-2); letter-spacing: 0; }
	.num.late { color: var(--late); }
	.qty { margin-left: 8px; font-family: 'Libre Franklin', sans-serif; font-size: 11px; font-weight: 700; color: var(--oak); background: var(--ink-2); padding: 1px 6px; border-radius: 3px; vertical-align: 2px; }

	/* index card: dark stock, red top rule, rod hole */
	.icard, .bigcard, .pulled { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 16px 14px 22px; background: var(--card); border: 1px solid var(--card-edge); border-radius: 4px; text-align: left; box-shadow: 0 2px 0 var(--oak-2), 0 6px 14px rgba(0, 0, 0, 0.4); background-image: linear-gradient(var(--redrule), var(--redrule)); background-size: 100% 1.5px; background-position: 0 34px; background-repeat: no-repeat; }
	.icard { padding-top: 10px; background-position: 0 38px; }
	.icard .num { margin: 14px 0 6px; }
	.icard::after, .rod { content: ''; position: absolute; left: 50%; bottom: 7px; width: 10px; height: 10px; margin-left: -5px; border-radius: 50%; background: var(--oak); box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.6); }
	.c-title { font-weight: 700; min-height: 24px; line-height: 1.2; white-space: nowrap; }
	.c-sub { color: var(--ink-2); font-size: 13px; line-height: 1.3; }
	.mini-stamp { position: absolute; top: 50px; right: 8px; padding: 1px 6px; border: 2px solid var(--late); border-radius: 3px; color: var(--late); font-family: 'Courier Prime', monospace; font-weight: 700; font-size: 11px; text-transform: uppercase; transform: rotate(6deg); }

	.btn-brass { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 52px; padding: 0 22px; border-radius: 6px; background: var(--brass); color: var(--oak); font-weight: 800; font-size: 16px; }
	.btn-brass.sm { min-height: 36px; padding: 0 12px; font-size: 14px; }
	.btn-line { display: inline-flex; align-items: center; gap: 6px; min-height: 38px; padding: 0 12px; border: 1.5px solid var(--brass); color: var(--brass); border-radius: 6px; font-weight: 700; font-size: 14px; }
	.btn-line.sm { min-height: 34px; padding: 0 10px; font-size: 13px; }
	.btn-text { display: inline-flex; align-items: center; gap: 5px; min-height: 40px; color: var(--brass); font-weight: 600; font-size: 14px; }

	.photo { display: inline-grid; place-items: center; flex-shrink: 0; border-radius: 3px; background: hsl(var(--h) 16% 30%); color: hsl(var(--h) 30% 88%); }

	/* home */
	.search { display: flex; align-items: center; gap: 10px; min-height: 50px; padding: 0 14px; background: var(--oak-2); border: 1px solid var(--card-edge); border-radius: 6px; color: var(--ink-2); }
	.search span { flex: 1; }
	.search kbd { font: inherit; font-size: 12px; border: 1px solid var(--ink-3); border-radius: 3px; padding: 0 6px; color: var(--ink-3); }
	.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.dividers { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding-top: 22px; }
	.divider { position: relative; display: flex; flex-direction: column; text-align: left; color: var(--ink); }
	.divider .tab { position: absolute; top: -22px; left: 0; display: inline-flex; align-items: center; gap: 5px; height: 23px; padding: 0 9px; background: var(--card); border: 1px solid var(--card-edge); border-bottom: 0; border-radius: 6px 6px 0 0; font-size: 12px; font-weight: 700; color: var(--ink-2); }
	.divider .d-body { display: flex; flex-direction: column; justify-content: flex-end; gap: 2px; flex: 1; min-height: 64px; padding: 10px 12px; background: var(--card); border: 1px solid var(--card-edge); border-radius: 0 4px 4px 4px; font-weight: 700; font-size: 14px; line-height: 1.2; }
	.d-body em { font-style: normal; font-family: 'Courier Prime', monospace; font-weight: 400; font-size: 11.5px; color: var(--ink-2); white-space: nowrap; }
	.drawer { padding: 2px 12px; background: var(--card); border: 1px solid var(--card-edge); border-radius: 4px; }
	.entry { display: flex; align-items: center; gap: 12px; padding: 10px 0; }
	.entry + .entry { border-top: 1px solid var(--ruled); }
	.e-text { flex: 1; min-width: 0; }
	.e-name { font-weight: 700; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.e-sub { display: flex; align-items: center; gap: 4px; color: var(--ink-2); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.callno { font-size: 13px; font-weight: 700; color: var(--ink); }
	.callno.auto { color: var(--ink-3); font-weight: 400; }
	.callno.lg { font-size: 17px; }
	.places { display: flex; flex-wrap: wrap; gap: 8px; }
	.place-tab { display: inline-flex; flex-direction: column; align-items: flex-start; padding: 6px 12px 8px; background: var(--card); border: 1px solid var(--card-edge); border-radius: 6px 6px 2px 2px; font-size: 12px; color: var(--ink-2); line-height: 1.25; }
	.place-tab b { color: var(--ink); font-size: 14px; }

	/* item */
	.bigcard { align-items: stretch; padding: 12px 16px 30px; background-position: 0 44px; }
	.bc-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; min-height: 30px; }
	.bc-kind { font-size: 12px; color: var(--ink-3); }
	.bc-main { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-top: 12px; }
	.name { margin: 0; font-size: 22px; line-height: 1.15; font-weight: 700; }
	.name.sm { font-size: 18px; }
	.withdrawn .name { text-decoration: line-through; text-decoration-color: var(--gone); color: var(--ink-2); }
	.path { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; margin-top: 6px; color: var(--ink-2); font-size: 13.5px; }
	.path a { color: var(--ink); text-decoration: underline; text-decoration-color: var(--ink-3); text-underline-offset: 3px; }
	.lines { margin-top: 12px; }
	.ln { display: grid; grid-template-columns: 120px 1fr; align-items: center; min-height: 34px; border-bottom: 1px solid var(--ruled); font-size: 13px; color: var(--ink-2); }
	.ln b { font-size: 15px; color: var(--ink); }
	.strip { display: flex; gap: 8px; margin-top: 14px; }
	.add-photo { display: grid; place-items: center; width: 36px; height: 36px; border: 1.5px dashed var(--ink-3); border-radius: 3px; color: var(--ink-2); }
	.stamp { position: absolute; right: 14px; top: 284px; padding: 4px 10px; border: 3px double; border-radius: 4px; font-family: 'Courier Prime', monospace; font-weight: 700; font-size: 15px; text-transform: uppercase; letter-spacing: 0.04em; transform: rotate(-8deg); mix-blend-mode: screen; opacity: 0.92; }
	.stamp.due { color: var(--due); }
	.stamp.late { color: var(--late); }
	.stamp.gone { color: var(--gone); }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
	.chip { min-height: 36px; padding: 0 14px; background: var(--oak-2); border: 1px solid var(--card-edge); border-radius: 6px; font-weight: 700; font-size: 14px; }
	.chip.faint { display: inline-flex; align-items: center; gap: 6px; border-style: dashed; color: var(--ink-2); font-weight: 500; }
	.slip { display: flex; flex-direction: column; gap: 12px; margin-top: 16px; padding: 14px; border: 1px solid var(--card-edge); border-radius: 4px; background: var(--oak-2); }
	.slip.lent { border-color: var(--due); }
	.slip.overdue { border-color: var(--late); }
	.slip p { margin: 0; font-size: 16px; }
	.late-t { color: var(--late); font-weight: 700; }
	.note { padding: 14px; background: var(--card); border: 1px dashed var(--ink-3); border-radius: 4px; }
	.note p { margin: 0 0 8px; }
	.note-act { display: flex; gap: 14px; align-items: center; }
	.kv { display: grid; grid-template-columns: 110px 1fr auto; align-items: center; gap: 8px; min-height: 46px; }
	.kv + .kv { border-top: 1px solid var(--ruled); }
	.kv > span:first-child { color: var(--ink-2); font-size: 13px; }
	.tags { display: flex; gap: 6px; flex-wrap: wrap; }
	.tags em { font-style: normal; font-size: 13px; font-weight: 600; padding: 1px 9px; background: var(--oak-2); border: 1px solid var(--card-edge); border-radius: 3px; }
	.adds { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
	.adds button { min-height: 34px; padding: 0 12px; border: 1.5px dashed var(--ink-3); border-radius: 6px; font-size: 13px; color: var(--ink-2); font-weight: 600; }
	.isolated { margin-top: 48px; padding-top: 16px; border-top: 1px solid var(--card-edge); }
	.danger { min-height: 44px; color: var(--late); font-weight: 700; }

	/* move */
	.taskbar { display: flex; align-items: center; justify-content: space-between; padding: 8px 16px; background: var(--due); color: var(--oak); font-weight: 800; font-size: 14px; }
	.taskbar button { min-height: 32px; padding: 0 12px; border: 2px solid var(--oak); border-radius: 6px; }
	.dest-lead { margin: 4px 2px 30px; color: var(--ink-2); font-size: 14px; }
	.dest-divider { position: relative; display: block; width: 100%; text-align: left; }
	.dest-divider .tab { position: absolute; top: -26px; left: 0; height: 28px; padding: 0 14px; display: inline-flex; align-items: center; background: var(--brass); color: var(--oak); border-radius: 6px 6px 0 0; font-weight: 800; font-size: 14px; }
	.dd-body { display: flex; flex-direction: column; gap: 4px; padding: 14px 16px; background: color-mix(in oklab, var(--brass) 16%, var(--card)); border: 2px solid var(--brass); border-radius: 0 6px 6px 6px; }
	.dd-path { font-size: 22px; font-weight: 700; line-height: 1.15; }
	.dd-hint { color: var(--ink-3); font-size: 12px; }
	.camrow { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 46px; margin-top: 12px; padding: 0 14px; border: 1px dashed var(--ink-3); border-radius: 6px; color: var(--ink-2); font-size: 14px; }
	.tally { display: flex; align-items: baseline; gap: 10px; margin: 20px 2px 10px; }
	.tally-l { flex: 1; color: var(--ink-2); font-size: 14px; }
	.filed { display: flex; flex-direction: column; }
	.fcard { position: relative; display: flex; align-items: center; gap: 12px; padding: 10px 12px; background: var(--card); border: 1px solid var(--card-edge); border-radius: 4px 4px 0 0; box-shadow: 0 -1px 0 var(--oak); }
	.fcard + .fcard { margin-top: -2px; }
	.fcard.fresh { animation: file 560ms cubic-bezier(0.16, 1, 0.3, 1); z-index: 1; }
	@keyframes file { 0% { transform: translateY(-34px) rotate(-2.5deg); opacity: 0; } 55% { opacity: 1; } 100% { transform: none; } }
	.fcard.undone { opacity: 0.45; }
	.fcard.undone .e-name { text-decoration: line-through; }
	:global(.cat .spin) { animation: spin 0.9s linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
	.toast { position: absolute; left: 12px; right: 12px; bottom: 88px; display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 6px; background: var(--ink); color: var(--oak); font-size: 13px; font-weight: 600; box-shadow: 0 10px 24px rgba(0, 0, 0, 0.55); }
	.toast span { flex: 1; }
	.toast button { font-weight: 800; text-decoration: underline; text-underline-offset: 3px; }

	/* scan */
	.camera { display: flex; flex-direction: column; height: 100%; background: #0b0a08; }
	.cam-top { display: flex; align-items: center; gap: 22px; padding: 16px 20px; }
	.cam-top .ble { flex: 1; color: var(--ink); font-weight: 600; }
	.scene { position: relative; flex: 1; overflow: hidden; background: #1a1713; }
	.box-edge { position: absolute; left: -10%; right: -10%; top: 30%; bottom: 18%; background: #4d3c27; transform: rotate(-4deg); }
	.sticker { position: absolute; left: 50%; top: 40%; display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: #efece4; color: #15120e; border-radius: 2px; transform: translate(-50%, -50%) rotate(-4deg); font-size: 15px; line-height: 1.05; }
	.finder { position: absolute; left: 50%; top: 40%; width: 220px; height: 150px; transform: translate(-50%, -50%); }
	.c { position: absolute; width: 28px; height: 28px; border: 0 solid var(--brass); }
	.tl { left: 0; top: 0; border-left-width: 4px; border-top-width: 4px; }
	.tr { right: 0; top: 0; border-right-width: 4px; border-top-width: 4px; }
	.bl { left: 0; bottom: 0; border-left-width: 4px; border-bottom-width: 4px; }
	.br { right: 0; bottom: 0; border-right-width: 4px; border-bottom-width: 4px; }
	.finder.read .c { border-color: var(--ok); }
	.pulled { position: absolute; left: 14px; right: 14px; bottom: -8px; align-items: stretch; padding: 12px 16px 30px; background-position: 0 44px; animation: pull 520ms cubic-bezier(0.16, 1, 0.3, 1) both; }
	@keyframes pull { from { transform: translateY(100%); } }
	.cam-bottom { padding: 18px 16px 30px; min-height: 90px; }
	.cam-hint { margin: 0; text-align: center; color: var(--ink-2); }
	.cam-hint.fail { color: var(--late); font-weight: 700; }

	.flash { position: absolute; inset: 0; z-index: 20; pointer-events: none; animation: frame 700ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
	.flash.ok { box-shadow: inset 0 0 0 10px var(--ok); }
	.flash.fail { box-shadow: inset 0 0 0 10px var(--late); animation-name: frame-fail; }
	@keyframes frame { from { opacity: 1; } to { opacity: 0; } }
	@keyframes frame-fail { 0%, 30%, 60% { opacity: 1; } 15%, 45% { opacity: 0.2; } 100% { opacity: 0; } }

	/* ---- flavours (round 3: variations of C) ---- */
	/* C2 cream: real cream card stock on the dark oak; ink is redefined on every card surface */
	.cream { --card: #ebe2cd; --card-edge: #c9bb99; --ruled: #d8cbae; --redrule: #c4402f; }
	.cream :is(.icard, .bigcard, .pulled, .drawer, .divider .tab, .d-body, .dd-body, .fcard, .note, .place-tab, .tags em) {
		--ink: #1f1a13; --ink-2: #554a39; --ink-3: #7a6d57; --brass: #7d5a17; --late: #c8321f; --due: #9a6408; --gone: #6f6757; --oak: #b8aa88;
		color: var(--ink);
	}
	.cream .stamp { mix-blend-mode: multiply; }
	.cream .photo { background: hsl(var(--h) 18% 40%); }
	.cream .tags em { background: #ddd2b9; }

	/* C3 quiet: sans for names, the typewriter only for catalogue numbers, no rod holes or rules on list cards */
	.quiet :is(.e-name, .name, .ln b, .dd-path) { font-family: 'Libre Franklin', sans-serif; letter-spacing: -0.01em; }
	.quiet .name { font-size: 25px; font-weight: 800; }
	.quiet .dd-path { font-weight: 800; }
	.quiet .icard { background-image: none; padding-top: 14px; }
	.quiet .icard::after { display: none; }
	.quiet .icard .num { margin: 8px 0 4px; }
	.quiet .stamp { font-size: 13px; border-width: 2px; border-style: solid; }

	/* C4 reading room: banker's-lamp green instead of oak */
	.reading { --oak: #0d1d17; --oak-2: #132a21; --card: #1b3229; --card-edge: #2b4a3c; --ruled: #284237; --ink: #eef0e2; --ink-2: #b7c3b1; --ink-3: #889a8b; --redrule: #c2563f; }
	.reading .photo { background: hsl(var(--h) 14% 30%); }
	@media (prefers-reduced-motion: reduce) {
		.fcard.fresh, .pulled { animation: none; }
		.flash { animation-duration: 1ms; }
	}
</style>
