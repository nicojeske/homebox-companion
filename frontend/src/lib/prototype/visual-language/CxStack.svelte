<script lang="ts">
	/**
	 * PROTOTYPE C·Stack: flip through the drawer. Sections open with staggered tab dividers, lists are stacks of
	 * card edges (tap an edge to bring that card forward), the item's location is the tab above its card with its
	 * neighbours peeking behind, and moved items pile up behind the destination divider.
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
	const recent = [item('phones'), item('tent'), item('hdmi')];
	let front = $state(2);
</script>

{#snippet photo(it: (typeof ITEMS)[number], size: number)}
	{@const Icon = it.icon}
	<span class="photo" style="width:{size}px;height:{size}px;--h:{it.hue}"><Icon size={Math.round(size * 0.5)} strokeWidth={1.6} /></span>
{/snippet}

{#snippet divider(label: string, pos: number, extra = '')}
	<div class="dv" style="--pos:{pos}"><span class="dv-tab">{label}{#if extra}<em>{extra}</em>{/if}</span></div>
{/snippet}

<div class="cx stk" class:task={screen === 'move'}>
	{#key ps.flashKey}{#if ps.flash}<div class="flash {ps.flash}"></div>{/if}{/key}

	{#if screen === 'home'}
		<CxHeader title="Home" />
		<main>
			<label class="search"><Search size={18} strokeWidth={2} /><span>Search the catalogue</span><kbd>/</kbd></label>

			{@render divider('Needs attention', 0)}
			<div class="pair">
				<button class="icard"><span class="head"><b>Cleanup</b></span><span class="num">12</span><span class="sub">to fix · Basement 5 · Office 4 · 3 more</span><span class="rod"></span></button>
				<button class="icard"><span class="head"><b>Loans</b><span class="stamp overdue mini">Overdue</span></span><span class="num late">1 <small>of 3</small></span><span class="sub">Drill · Jonas · 19 days</span><span class="rod"></span></button>
			</div>

			{@render divider('Shortcuts', 1)}
			<div class="shorts">
				<button><Truck size={18} strokeWidth={2} /> Move things</button>
				<button><Layers size={18} strokeWidth={2} /> Scan a shelf</button>
				<button><Printer size={18} strokeWidth={2} /> Print tags<em class="typed">next {NEXT_TAG}</em></button>
			</div>

			{@render divider('Recently added', 2, '3 this week')}
			<div class="stack">
				{#each recent as it, i (it.id)}
					{#if i === front}
						<div class="icard frontcard">
							<span class="head"><span class="callno" class:auto={it.tag.startsWith('999')}>{it.tag}</span><span class="kind">{it.path.join(' › ')}</span></span>
							<div class="fc-main">{@render photo(it, 56)}<span class="typed fc-name">{it.name}{#if it.qty} ×{it.qty}{/if}</span></div>
							<span class="rod"></span>
						</div>
					{:else}
						<button class="edge" onclick={() => (front = i)}><span class="typed">{it.name}</span><span class="callno">{it.tag}</span></button>
					{/if}
				{/each}
			</div>

			{@render divider('Recent places', 0)}
			<div class="places">
				{#each [['Basement', 'Shelf B'], ['Office', 'Cable box'], ['Garage', 'Wall rack']] as p, i (p.join())}
					<button class="ptab" style="--i:{i}"><small>{p[0]}</small>{p[1]}</button>
				{/each}
			</div>
		</main>
		<CxTabs active="home" />
	{:else if screen === 'item'}
		<CxHeader title="Item" back />
		<main>
			<div class="loc-tab"><span class="typed">Basement › Workbench</span><em>4 cards</em></div>
			<div class="neighbours">
				<button class="edge n2"><span class="typed">Cordless drill 18V</span><span class="callno">001-031</span></button>
				<button class="edge n1"><span class="typed">Drill bit set, 32 pcs</span><span class="callno">001-207</span></button>
			</div>
			<article class="icard big" class:withdrawn={st === 'gone'}>
				<span class="head"><span class="callno lg">{drill.tag}</span><span class="kind">Tools · Power tools</span></span>
				<div class="big-main">
					<div>
						<h2 class="typed name">{drill.name}</h2>
						<div class="path"><a href="#loc">Home</a><ChevronRight size={13} /><a href="#loc">Basement</a><ChevronRight size={13} /><a href="#loc">Workbench</a></div>
					</div>
					{@render photo(drill, 84)}
				</div>
				<div class="strip">{@render photo(drill, 36)}{@render photo(item('wrench'), 36)}<button class="addp" aria-label="Add photo"><Camera size={16} strokeWidth={2} /></button></div>
				{#if st !== 'home'}<span class="stamp {st} onbig">{st === 'gone' ? 'Withdrawn · sold' : st === 'overdue' ? 'Overdue · 19 days' : 'Due 1 Dec 2026'}</span>{/if}
				<span class="rod"></span>
			</article>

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
				{@render divider('Needs a look', 1, '1')}
				<div class="flag">
					<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
					<div class="row"><button class="btn-line"><GitCompare size={15} strokeWidth={2} /> Compare</button><button class="btn-text">Not a duplicate</button></div>
				</div>
			{/if}

			{@render divider('Details', 2)}
			<div class="kv"><span>Asset tag</span><b>{drill.tag}</b><button class="btn-text">Reprint</button></div>
			<div class="kv"><span>Tags</span><span class="tags"><em>Tools</em><em>Power tools</em></span></div>
			<div class="kv"><span>Manufacturer</span><b>Bosch</b></div>
			<div class="kv"><span>Model</span><b>GSR 18V-55</b></div>
			<div class="adds"><button>+ Serial</button><button>+ Price</button><button>+ Notes</button><button>+ Barcode</button></div>
			<div class="iso"><button class="danger">Delete item</button></div>
		</main>
	{:else if screen === 'move'}
		<CxHeader title="Move things" back />
		<div class="taskbar"><span>Moving: scans go to this task</span><button>Done</button></div>
		<main>
			<p class="lead">Scanned items are filed behind</p>
			<div class="dest">
				<span class="dest-tab">Shelf B</span>
				<div class="dest-body"><span class="typed dest-path">Basement › Shelf B</span><span class="hint">Scan another location to switch · tap to change</span></div>
			</div>
			<div class="pile" aria-label="Filed this session">
				{#each ps.log as r (r.id)}
					<div class="pcard" class:fresh={r.fresh} class:undone={r.status === 'undone'}>
						{@render photo(r.item, 34)}
						<div class="pc-text">
							<span class="typed pc-name">{r.item.name}</span>
							<span class="pc-sub">{#if r.status === 'queued'}<Loader size={12} class="spin" /> {r.note}{:else}{r.note}{/if}</span>
						</div>
						{#if r.status === 'done' && r.note !== 'already here'}<button class="btn-line sm" onclick={() => ps.undo(r)}><Undo2 size={14} strokeWidth={2} /> Undo</button>{/if}
					</div>
				{/each}
				<div class="pile-foot"><span class="typed">{moved} filed this session</span><button class="btn-text"><Undo2 size={15} strokeWidth={2} /> Undo last</button></div>
			</div>
			<button class="camrow"><Camera size={18} strokeWidth={2} /> Camera off · BLE scanner only</button>
		</main>
		{#if ps.toast}<div class="toast"><span>{ps.toast.text}</span><button>{ps.toast.action}</button></div>{/if}
		<CxTabs />
	{:else}
		<CxCamera>
			{#snippet result()}
				<div class="rise">
					<div class="edge ghost"><span class="typed">Drill bit set, 32 pcs</span><span class="callno">001-207</span></div>
					<article class="icard">
						<span class="head"><span class="callno lg">{ps.scanRead!.tag}</span><span class="kind">opening…</span></span>
						<div class="big-main"><h2 class="typed name sm">{ps.scanRead!.name}</h2>{@render photo(ps.scanRead!, 52)}</div>
						<div class="path">{ps.scanRead!.path.join(' › ')}</div>
						<span class="rod"></span>
					</article>
				</div>
			{/snippet}
		</CxCamera>
	{/if}
</div>

<style>
	/* staggered divider tabs open each section */
	.dv { position: relative; height: 30px; margin: 22px 0 8px; border-bottom: 3px solid var(--card-edge); }
	.dv-tab { position: absolute; bottom: -3px; left: calc(var(--pos) * 21%); white-space: nowrap; display: inline-flex; align-items: baseline; gap: 8px; height: 30px; padding: 6px 12px 0; background: var(--card-edge); color: var(--ink); border-radius: 7px 7px 0 0; font-weight: 800; font-size: 14px; }
	.dv-tab em { font-style: normal; font-weight: 500; font-size: 12px; color: var(--ink-2); }
	main > .dv:first-of-type { margin-top: 18px; }
	.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.num { font-size: 44px; line-height: 1; font-weight: 800; letter-spacing: -0.03em; margin-top: 10px; }
	.num small { font-size: 19px; font-weight: 600; color: var(--ink-2); }
	.num.late { color: var(--late); }
	.sub { color: var(--ink-2); font-size: 13px; line-height: 1.3; }
	.stamp.mini { font-size: 10px; padding: 0 5px; border-width: 2px; border-style: solid; transform: rotate(5deg); }
	.shorts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
	.shorts button { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 12px; min-height: 84px; background: var(--card); border: 1px solid var(--card-edge); border-radius: 4px; font-weight: 700; font-size: 14px; line-height: 1.2; text-align: left; }
	.shorts em { font-style: normal; font-size: 11px; color: var(--ink-2); font-weight: 400; white-space: nowrap; }

	/* a stack: card edges, the front card open */
	.stack { display: flex; flex-direction: column; }
	.edge { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; min-height: 40px; margin-bottom: -4px; padding: 0 14px 4px; background: var(--card-2); border: 1px solid var(--card-edge); border-bottom: 0; border-radius: 4px 4px 0 0; color: var(--ink-2); font-size: 14px; box-shadow: 0 -2px 6px rgba(0, 0, 0, 0.35); text-align: left; }
	.edge:hover { color: var(--ink); }
	.frontcard { margin-bottom: -4px; }
	.frontcard:not(:last-child) { padding-bottom: 14px; }
	.stack > :last-child { margin-bottom: 0; }
	.kind { font-size: 12px; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.fc-main { display: flex; align-items: center; gap: 12px; margin-top: 10px; }
	.fc-name { font-size: 17px; font-weight: 700; line-height: 1.2; }
	.places { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
	.ptab { display: flex; flex-direction: column; align-items: flex-start; padding: 8px 12px 10px; margin-top: calc(var(--i) * 6px); background: var(--card); border: 1px solid var(--card-edge); border-radius: 8px 8px 2px 2px; font-weight: 700; font-size: 14px; line-height: 1.2; text-align: left; }
	.ptab small { font-weight: 400; font-size: 12px; color: var(--ink-2); }

	/* item: location tab above the card, neighbours peeking behind */
	.loc-tab { display: inline-flex; align-items: baseline; gap: 10px; height: 32px; padding: 6px 14px 0; background: var(--brass); color: var(--oak); border-radius: 7px 7px 0 0; font-weight: 700; font-size: 15px; }
	.loc-tab em { font-style: normal; font-size: 12px; font-weight: 600; opacity: 0.75; }
	.neighbours { border-top: 3px solid var(--brass); }
	.neighbours .edge { min-height: 34px; font-size: 13px; }
	.icard.big { padding-top: 12px; }
	.big-main { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-top: 12px; }
	.name { margin: 0; font-size: 22px; line-height: 1.15; }
	.name.sm { font-size: 18px; }
	.withdrawn .name { text-decoration: line-through; color: var(--ink-2); }
	.callno.lg { font-size: 17px; }
	.big-main + .path, .big-main .path { margin-top: 6px; }
	.strip { display: flex; gap: 8px; margin-top: 14px; }
	.addp { display: grid; place-items: center; width: 36px; height: 36px; border: 1.5px dashed var(--ink-3); border-radius: 3px; color: var(--ink-2); }
	.onbig { position: absolute; right: 16px; bottom: 26px; }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
	.gap { margin-top: 16px; }
	.flag { padding: 12px 14px; background: var(--card); border: 1px dashed var(--ink-3); border-radius: 0 4px 4px 4px; }
	.flag p { margin: 0 0 8px; }
	.row { display: flex; gap: 14px; align-items: center; }
	.iso { margin-top: 44px; padding-top: 14px; border-top: 1px solid var(--card-edge); }

	/* move: the pile behind the destination divider */
	.lead { margin: 4px 2px 34px; color: var(--ink-2); font-size: 14px; }
	.dest { position: relative; }
	.dest-tab { position: absolute; top: -30px; left: 0; display: inline-flex; align-items: center; height: 30px; padding: 0 16px; background: var(--brass); color: var(--oak); border-radius: 7px 7px 0 0; font-weight: 800; font-size: 15px; }
	.dest-body { display: flex; flex-direction: column; gap: 2px; padding: 12px 16px; background: color-mix(in oklab, var(--brass) 18%, var(--card)); border: 2px solid var(--brass); border-radius: 0 6px 6px 6px; }
	.dest-path { font-size: 21px; font-weight: 700; }
	.hint { font-size: 12px; color: var(--ink-3); }
	.pile { display: flex; flex-direction: column; margin: -2px 10px 0; }
	.pcard { position: relative; display: flex; align-items: center; gap: 10px; min-height: 52px; margin-top: -6px; padding: 10px 12px 8px; background: var(--card); border: 1px solid var(--card-edge); border-radius: 0 0 4px 4px; box-shadow: 0 4px 10px rgba(0, 0, 0, 0.35); }
	.pcard:first-child { margin-top: 0; }
	.pcard.fresh { animation: drop 560ms cubic-bezier(0.16, 1, 0.3, 1); z-index: 2; }
	@keyframes drop { 0% { transform: translateY(-46px) scale(1.03); opacity: 0; } 60% { opacity: 1; } 100% { transform: none; } }
	.pcard.undone { opacity: 0.45; }
	.pcard.undone .pc-name { text-decoration: line-through; }
	.pc-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
	.pc-name { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.pc-sub { display: flex; align-items: center; gap: 4px; font-size: 12.5px; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.pile-foot { display: flex; align-items: center; justify-content: space-between; padding: 8px 4px 0; color: var(--ink-2); font-size: 13px; }
	.camrow { margin-top: 18px; }

	/* scan: the card rises out of the stack */
	.rise { position: absolute; left: 14px; right: 14px; bottom: -6px; animation: rise 520ms cubic-bezier(0.16, 1, 0.3, 1) both; }
	@keyframes rise { from { transform: translateY(100%); } }
	.edge.ghost { margin-bottom: -4px; }
	@media (prefers-reduced-motion: reduce) { .pcard.fresh, .rise { animation: none; } }
</style>
