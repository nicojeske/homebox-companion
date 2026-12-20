<script lang="ts">
	/**
	 * PROTOTYPE C·Cabinet: the front of a card-catalogue cabinet. Home is a wall of drawers with brass label holders
	 * and pulls, Recently added is one drawer pulled open (card tops seen from above), places and the move
	 * destination are drawer labels, and a scan slides the drawer out with the card standing in it.
	 */
	import { Truck, Layers, Printer, Search, Sparkles, Camera, Undo2, Loader, GitCompare, ChevronRight } from 'lucide-svelte';
	import './catalogue-base.css';
	import { ps, ITEMS, item, NEXT_TAG, type Screen } from './state.svelte';
	import CxHeader from './CxHeader.svelte';
	import CxTabs from './CxTabs.svelte';
	import CxCamera from './CxCamera.svelte';

	let { screen }: { screen: Screen } = $props();
	const drill = item('drill');
	const st = $derived(ps.itemState);
	const lentish = $derived(st === 'lent' || st === 'overdue');
	const moved = $derived(ps.log.filter((r) => r.status === 'done' && r.note !== 'already here').length);
</script>

{#snippet photo(it: (typeof ITEMS)[number], size: number)}
	{@const Icon = it.icon}
	<span class="photo" style="width:{size}px;height:{size}px;--h:{it.hue}"><Icon size={Math.round(size * 0.5)} strokeWidth={1.6} /></span>
{/snippet}

{#snippet holder(text: string, sub = '')}
	<span class="holder"><span class="label typed">{text}</span>{#if sub}<small>{sub}</small>{/if}</span>
{/snippet}

<div class="cx cab" class:task={screen === 'move'}>
	{#key ps.flashKey}{#if ps.flash}<div class="flash {ps.flash}"></div>{/if}{/key}

	{#if screen === 'home'}
		<CxHeader title="Home" />
		<main>
			<label class="search"><Search size={18} strokeWidth={2} /><span>Search the catalogue</span><kbd>/</kbd></label>

			<div class="cabinet">
				<button class="drawer tall">
					{@render holder('Cleanup')}
					<span class="face-num">12</span>
					<span class="face-sub">to fix · Basement 5 · Office 4</span>
					<span class="pull"></span>
				</button>
				<button class="drawer tall">
					{@render holder('Loans')}
					<span class="face-num late">1<small> of 3</small></span>
					<span class="face-sub">overdue · Drill · Jonas</span>
					<span class="stamp overdue mini">Overdue</span>
					<span class="pull"></span>
				</button>
				<div class="row3">
					<button class="drawer"><Truck size={18} strokeWidth={2} />{@render holder('Move')}<span class="pull"></span></button>
					<button class="drawer"><Layers size={18} strokeWidth={2} />{@render holder('Shelf')}<span class="pull"></span></button>
					<button class="drawer"><Printer size={18} strokeWidth={2} />{@render holder('Print', `next ${NEXT_TAG}`)}<span class="pull"></span></button>
				</div>
			</div>

			<div class="open">
				<div class="tray">
					{#each [item('hdmi'), item('tent'), item('phones')] as it, i (it.id)}
						<div class="top" style="--i:{i}">
							{@render photo(it, 30)}
							<span class="typed t-name">{it.name}</span>
							<span class="callno" class:auto={it.tag.startsWith('999')}>{it.tag}</span>
						</div>
					{/each}
				</div>
				<button class="drawer front">{@render holder('Recently added', '3 this week')}<span class="pull"></span></button>
			</div>

			<h2 class="sec">Recent places</h2>
			<div class="cabinet places">
				{#each [['Basement', 'Shelf B'], ['Office', 'Cable box'], ['Garage', 'Wall rack']] as p (p.join())}
					<button class="drawer">{@render holder(p[1], p[0])}<span class="pull"></span></button>
				{/each}
			</div>
		</main>
		<CxTabs active="home" />
	{:else if screen === 'item'}
		<CxHeader title="Item" back />
		<main>
			<div class="drawer-head">
				{@render holder('Basement › Workbench')}
				<span class="pull"></span>
			</div>
			<div class="well">
				<article class="icard" class:withdrawn={st === 'gone'}>
					<span class="head"><span class="callno lg">{drill.tag}</span><span class="kind">Tools · Power tools</span></span>
					<div class="big-main">
						<div>
							<h2 class="typed name">{drill.name}</h2>
							<div class="path"><a href="#loc">Home</a><ChevronRight size={13} /><a href="#loc">Basement</a><ChevronRight size={13} /><a href="#loc">Workbench</a></div>
						</div>
						{@render photo(drill, 84)}
					</div>
					<div class="kv"><span>Manufacturer</span><b>Bosch</b></div>
					<div class="kv"><span>Model</span><b>GSR 18V-55</b></div>
					<div class="strip">{@render photo(drill, 36)}{@render photo(item('wrench'), 36)}<button class="addp" aria-label="Add photo"><Camera size={16} strokeWidth={2} /></button></div>
					{#if st !== 'home'}<span class="stamp {st} onbig">{st === 'gone' ? 'Withdrawn · sold' : st === 'overdue' ? 'Overdue · 19 days' : 'Due 1 Dec 2026'}</span>{/if}
					<span class="rod"></span>
				</article>
			</div>

			<div class="chips">
				<button class="chip">Move</button>
				{#if !lentish}<button class="chip">Lend…</button>{/if}
				{#if st !== 'gone'}<button class="chip">Gone…</button>{/if}
				<button class="chip faint"><Sparkles size={14} strokeWidth={2} /> Fill empty fields from photos</button>
			</div>

			{#if lentish}
				<div class="slip {st} gap"><p>With <b>Jonas</b> since 12 Nov · due back 1 Dec{#if st === 'overdue'}<span class="late-t"> · 19 days overdue</span>{/if}</p><button class="btn-brass">Returned</button></div>
			{:else if st === 'gone'}
				<div class="slip gap"><p>Sold, 19 Dec 2026</p><button class="btn-brass">Not gone after all</button></div>
			{/if}

			{#if st !== 'gone'}
				<h2 class="sec">Needs a look · 1</h2>
				<div class="flag">
					<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
					<div class="row"><button class="btn-line"><GitCompare size={15} strokeWidth={2} /> Compare</button><button class="btn-text">Not a duplicate</button></div>
				</div>
			{/if}

			<h2 class="sec">Details</h2>
			<div class="kv"><span>Asset tag</span><b>{drill.tag}</b><button class="btn-text">Reprint</button></div>
			<div class="kv"><span>Tags</span><span class="tags"><em>Tools</em><em>Power tools</em></span></div>
			<div class="kv"><span>Purchased from</span><b>Hornbach</b></div>
			<div class="adds"><button>+ Serial</button><button>+ Price</button><button>+ Notes</button><button>+ Barcode</button></div>
			<div class="iso"><button class="danger">Delete item</button></div>
		</main>
	{:else if screen === 'move'}
		<CxHeader title="Move things" back />
		<div class="taskbar"><span>Moving: scans go to this task</span><button>Done</button></div>
		<main>
			<p class="lead">Scanned items go into this drawer</p>
			<div class="open">
				<div class="tray deep">
					{#each ps.log as r, i (r.id)}
						<div class="top" class:fresh={r.fresh} class:undone={r.status === 'undone'} style="--i:{Math.min(i, 3)}">
							{@render photo(r.item, 30)}
							<span class="t-text"><span class="typed t-name">{r.item.name}</span><span class="t-sub">{#if r.status === 'queued'}<Loader size={11} class="spin" /> {r.note}{:else}{r.note}{/if}</span></span>
							{#if r.status === 'done' && r.note !== 'already here'}<button class="btn-line sm" onclick={() => ps.undo(r)}><Undo2 size={13} strokeWidth={2} /> Undo</button>{/if}
						</div>
					{/each}
				</div>
				<button class="drawer front big">
					{@render holder('Basement › Shelf B', 'scan another location to switch · tap to change')}
					<span class="pull"></span>
				</button>
			</div>
			<div class="tally"><span class="typed">{moved} filed this session</span><button class="btn-text"><Undo2 size={15} strokeWidth={2} /> Undo last</button></div>
			<button class="camrow"><Camera size={18} strokeWidth={2} /> Camera off · BLE scanner only</button>
		</main>
		{#if ps.toast}<div class="toast"><span>{ps.toast.text}</span><button>{ps.toast.action}</button></div>{/if}
		<CxTabs />
	{:else}
		<CxCamera>
			{#snippet result()}
				<div class="slide">
					<div class="tray scan-tray">
						<article class="icard">
							<span class="head"><span class="callno lg">{ps.scanRead!.tag}</span><span class="kind">opening…</span></span>
							<div class="big-main"><h2 class="typed name sm">{ps.scanRead!.name}</h2>{@render photo(ps.scanRead!, 48)}</div>
						</article>
					</div>
					<div class="drawer front">{@render holder(ps.scanRead!.path.join(' › '))}<span class="pull"></span></div>
				</div>
			{/snippet}
		</CxCamera>
	{/if}
</div>

<style>
	/* a drawer face: dark oak, a brass label holder with a typed card, a brass pull */
	.cabinet { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 14px; padding: 6px; background: #0e0c09; border: 1px solid var(--card-edge); border-radius: 6px; }
	.row3 { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
	.drawer { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 86px; padding: 10px 8px 22px; background: linear-gradient(#2a2219, #221b14); border: 1px solid #3a2f22; border-radius: 3px; box-shadow: inset 0 1px 0 rgba(255, 230, 190, 0.06), inset 0 -2px 0 rgba(0, 0, 0, 0.35); color: var(--brass); }
	.drawer.tall { min-height: 150px; justify-content: flex-start; padding-top: 12px; }
	.holder { display: flex; flex-direction: column; align-items: center; gap: 1px; min-width: 70%; padding: 3px 3px 4px; border: 2px solid var(--brass); border-radius: 2px; background: #15110c; box-shadow: 0 1px 0 rgba(0, 0, 0, 0.6); }
	.label { padding: 1px 8px; background: var(--card-2); color: var(--ink); font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
	.holder small { font-family: 'Courier Prime', monospace; font-size: 10.5px; color: var(--ink-2); white-space: nowrap; }
	.pull { position: absolute; bottom: 7px; left: 50%; width: 36px; height: 9px; margin-left: -18px; border: 2px solid var(--brass); border-top: 0; border-radius: 0 0 18px 18px; }
	.face-num { margin-top: 10px; font-size: 44px; font-weight: 800; line-height: 1; color: var(--ink); letter-spacing: -0.03em; }
	.face-num small { font-size: 18px; font-weight: 600; color: var(--ink-2); letter-spacing: 0; }
	.face-num.late { color: var(--late); }
	.face-sub { font-size: 12.5px; color: var(--ink-2); text-align: center; }
	.stamp.mini { position: absolute; top: 112px; right: 10px; font-size: 10px; padding: 0 5px; border-width: 2px; border-style: solid; transform: rotate(8deg); }
	.places { grid-template-columns: repeat(3, 1fr); margin-top: 0; }

	/* one drawer pulled open: card tops seen from above, the drawer front below */
	.open { margin-top: 14px; }
	.tray { display: flex; flex-direction: column; gap: 0; padding: 10px 12px 6px; background: #0f0c09; border: 1px solid var(--card-edge); border-bottom: 0; border-radius: 6px 6px 0 0; box-shadow: inset 0 8px 14px rgba(0, 0, 0, 0.6); }
	.top { display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 6px 10px; margin-top: -2px; background: var(--card); border: 1px solid var(--card-edge); border-radius: 3px 3px 0 0; box-shadow: 0 -3px 0 #0f0c09; transform: scaleX(calc(1 - var(--i) * 0.02)); transform-origin: center bottom; }
	.top.fresh { animation: file 520ms cubic-bezier(0.16, 1, 0.3, 1); }
	@keyframes file { from { transform: translateY(-30px); opacity: 0; } }
	.top.undone { opacity: 0.45; }
	.top.undone .t-name { text-decoration: line-through; }
	.t-name { flex: 1; min-width: 0; font-weight: 700; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.t-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
	.t-sub { display: flex; align-items: center; gap: 4px; font-size: 12px; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.drawer.front { width: 100%; min-height: 64px; border-radius: 0 0 4px 4px; }
	.drawer.front.big { min-height: 96px; }
	.drawer.front.big .label { font-size: 19px; padding: 3px 12px; }
	.lead { margin: 4px 2px 0; color: var(--ink-2); font-size: 14px; }
	.tally { display: flex; align-items: center; justify-content: space-between; margin: 10px 2px 12px; color: var(--ink-2); font-size: 13px; }

	/* item: the drawer label as the location header, the card standing in the open drawer */
	.drawer-head { position: relative; display: flex; justify-content: center; padding: 12px 10px 24px; background: linear-gradient(#2a2219, #221b14); border: 1px solid #3a2f22; border-radius: 4px 4px 0 0; }
	.drawer-head .label { font-size: 16px; }
	.well { padding: 12px 10px 14px; background: #0f0c09; border: 1px solid var(--card-edge); border-top: 0; border-radius: 0 0 6px 6px; box-shadow: inset 0 10px 16px rgba(0, 0, 0, 0.6); }
	.big-main { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin: 12px 0 8px; }
	.name { margin: 0 0 6px; font-size: 22px; line-height: 1.15; }
	.name.sm { font-size: 18px; }
	.withdrawn .name { text-decoration: line-through; color: var(--ink-2); }
	.kind { font-size: 12px; color: var(--ink-3); }
	.callno.lg { font-size: 17px; }
	.strip { display: flex; gap: 8px; margin-top: 12px; }
	.addp { display: grid; place-items: center; width: 36px; height: 36px; border: 1.5px dashed var(--ink-3); border-radius: 3px; color: var(--ink-2); }
	.onbig { position: absolute; right: 14px; bottom: 26px; }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
	.gap { margin-top: 16px; }
	.flag { padding: 12px 14px; background: var(--card); border: 1px dashed var(--ink-3); border-radius: 4px; }
	.flag p { margin: 0 0 8px; }
	.row { display: flex; gap: 14px; align-items: center; }
	.iso { margin-top: 44px; padding-top: 14px; border-top: 1px solid var(--card-edge); }

	/* scan: the drawer slides out with the card standing in it */
	.slide { position: absolute; left: 14px; right: 14px; bottom: 0; animation: slide 540ms cubic-bezier(0.16, 1, 0.3, 1) both; }
	@keyframes slide { from { transform: translateY(110%); } }
	.scan-tray { padding: 10px; }
	@media (prefers-reduced-motion: reduce) { .top.fresh, .slide { animation: none; } }
</style>
