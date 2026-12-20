<script lang="ts">
	/**
	 * PROTOTYPE (branch prototype/desk-light, throwaway): the decided phone screens of the Card catalogue
	 * (variant C from prototype/visual-language), ported to the theme variables so each light direction
	 * can be judged on the phone too. Layout and content unchanged from the night-drawer winner.
	 */
	import {
		House, Search, ScanLine, ListChecks, Ellipsis, Bluetooth, Plus, ChevronLeft, ChevronRight,
		Printer, Layers, Truck, Undo2, Images, Camera, Flashlight, X, GitCompare
	} from 'lucide-svelte';
	import { dp, item, NEXT_TAG, isAuto, type Item, type PhoneScreen } from './state.svelte';
	import DataMatrix from '../visual-language/DataMatrix.svelte';

	let { screen }: { screen: PhoneScreen } = $props();
	const drill = item('drill');
	const st = $derived(dp.itemState);
	const lentish = $derived(st === 'lent' || st === 'overdue');
	const SW = 2;
	const filed = [
		{ it: item('hdmi'), note: 'from Office › Cable box', fresh: true },
		{ it: item('tent'), note: 'already here', fresh: false },
		{ it: item('cord'), note: 'from Garage › Wall rack', fresh: false }
	];
</script>

{#snippet photo(it: Item, size: number)}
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
		<button aria-label="Scan"><span class="disc"><ScanLine size={28} strokeWidth={2.5} /></span></button>
		<button><span class="badge-wrap"><ListChecks size={22} strokeWidth={SW} /><b class="count">12</b></span><span>Cleanup</span></button>
		<button><span class="badge-wrap"><Ellipsis size={22} strokeWidth={SW} /><b class="dot"></b></span><span>More</span></button>
	</nav>
{/snippet}

{#snippet entry(it: Item, sub: string)}
	<div class="entry">
		{@render photo(it, 42)}
		<div class="e-text">
			<div class="e-name">{it.name}{#if it.qty}<span class="qty">{it.qty} pcs</span>{/if}</div>
			<div class="e-sub">{sub}</div>
		</div>
		<span class="callno" class:auto={isAuto(it.tag)}>{it.tag}</span>
	</div>
{/snippet}

<div class="ph" class:task={screen === 'move'}>
	{#if screen === 'home'}
		{@render header('Home')}
		<main class="scroll">
			<label class="search"><Search size={18} strokeWidth={SW} /><span>Search the catalogue</span><kbd>/</kbd></label>

			<h2 class="sec"><span class="t">Needs attention</span></h2>
			<div class="pair">
				<button class="icard stock">
					<span class="c-title">Cleanup</span>
					<span class="num">12</span>
					<span class="c-sub">to fix · Basement 5 · Office 4 · 3 more</span>
				</button>
				<button class="icard stock">
					<span class="c-title">Loans<span class="mini-stamp">Overdue</span></span>
					<span class="num late">1 <small>of 3</small></span>
					<span class="c-sub">overdue · Drill · Jonas · 19 days</span>
				</button>
			</div>

			<h2 class="sec"><span class="t">Shortcuts</span></h2>
			<div class="dividers">
				<button class="divider"><span class="tab"><Truck size={14} strokeWidth={SW} /> Move</span><span class="d-body stock">Move things</span></button>
				<button class="divider"><span class="tab"><Layers size={14} strokeWidth={SW} /> Shelf</span><span class="d-body stock">Scan a shelf</span></button>
				<button class="divider"><span class="tab"><Printer size={14} strokeWidth={SW} /> Print</span><span class="d-body stock">Print tags <em>next {NEXT_TAG}</em></span></button>
			</div>

			<h2 class="sec"><span class="t">Recently added</span><span class="gw">Cable box — Desk drawer</span></h2>
			<div class="drawer stock">
				{@render entry(item('hdmi'), 'Office › Cable box')}
				{@render entry(item('tent'), 'Basement › Shelf B › Top')}
				{@render entry(item('phones'), 'Office › Desk drawer')}
			</div>

			<h2 class="sec"><span class="t">Recent places</span></h2>
			<div class="places">
				{#each [['Basement', 'Shelf B'], ['Office', 'Cable box'], ['Garage', 'Wall rack']] as p (p.join())}
					<button class="place-tab stock"><span>{p[0]}</span><b>{p[1]}</b></button>
				{/each}
			</div>
		</main>
		{@render tabs('home')}
	{:else if screen === 'item'}
		{@render header('Item', true)}
		<main class="scroll">
			<article class="bigcard stock" class:withdrawn={st === 'gone'}>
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

			<div class="chips" style="margin-top:16px">
				<button class="chip">Move</button>
				{#if !lentish}<button class="chip">Lend…</button>{/if}
				{#if st !== 'gone'}<button class="chip">Gone…</button>{/if}
				<button class="chip faint"><Images size={15} strokeWidth={SW} /> Fill empty fields from photos</button>
			</div>

			{#if lentish}
				<div class="slip {st}" style="margin-top:16px">
					<p>With <b>Jonas</b> since 12 Nov · due back 1 Dec{#if st === 'overdue'}<span class="late-t"> · 19 days overdue</span>{/if}</p>
					<button class="btn-brass">Returned</button>
				</div>
			{:else if st === 'gone'}
				<div class="slip gone" style="margin-top:16px">
					<p>Sold, 19 Dec 2026</p>
					<button class="btn-brass">Not gone after all</button>
				</div>
			{/if}

			{#if st !== 'gone'}
				<h2 class="sec"><span class="t">Needs a look<em>1</em></span></h2>
				<div class="note">
					<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
					<div class="note-act">
						<button class="btn-line"><GitCompare size={15} strokeWidth={SW} /> Compare</button>
						<button class="btn-text">Not a duplicate</button>
					</div>
				</div>
			{/if}

			<h2 class="sec"><span class="t">Details</span></h2>
			<div class="drawer stock">
				<div class="kv"><span>Asset tag</span><b>{drill.tag}</b><button class="btn-text">Reprint</button></div>
				<div class="kv"><span>Tags</span><span class="tags"><em>Tools</em><em>Power tools</em></span></div>
			</div>
			<div class="adds" style="margin-top:12px"><button>+ Serial</button><button>+ Price</button><button>+ Notes</button><button>+ Barcode</button></div>
			<div class="isolated"><button class="danger">Delete item</button></div>
		</main>
	{:else if screen === 'move'}
		{@render header('Move things', true)}
		<div class="taskbar"><span>Moving: scans go to this task</span><button>Done</button></div>
		<main class="scroll">
			<p class="dest-lead">Scanned items are filed behind</p>
			<button class="dest-divider">
				<span class="tab">Shelf B</span>
				<span class="dd-body"><span class="dd-path">Basement › Shelf B</span><span class="dd-hint">Scan another location to switch · tap to change</span></span>
			</button>
			<button class="camrow" style="margin-top:12px"><Camera size={18} strokeWidth={SW} /> Camera off · BLE scanner only</button>
			<div class="tally">
				<span class="num">2</span><span class="tally-l">filed this session</span>
				<button class="btn-text"><Undo2 size={15} strokeWidth={SW} /> Undo last</button>
			</div>
			<div>
				{#each filed as r (r.it.id)}
					<div class="fcard stock" class:fresh={r.fresh}>
						{@render photo(r.it, 40)}
						<div class="e-text">
							<div class="e-name">{r.it.name}</div>
							<div class="e-sub">{r.note}</div>
						</div>
						{#if r.note !== 'already here'}<button class="btn-line sm"><Undo2 size={14} strokeWidth={SW} /> Undo</button>{/if}
					</div>
				{/each}
			</div>
		</main>
		<div class="toast"><span>That's a product barcode (4006381333931): not used while moving</span><button>Open</button></div>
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
				<div class="finder"><i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i></div>
				<article class="pulled stock">
					<div class="bc-head"><span class="callno lg">{drill.tag}</span><span class="bc-kind">opening…</span></div>
					<div class="bc-main"><h2 class="name sm">{drill.name}</h2>{@render photo(drill, 52)}</div>
					<div class="path">{drill.path.join(' › ')}</div>
					<span class="rod" aria-hidden="true"></span>
				</article>
			</div>
			<div class="cam-bottom"></div>
		</div>
	{/if}
</div>

<style>
	.ph { display: flex; flex-direction: column; height: 100%; position: relative; }
	.ph.task { box-shadow: inset 0 0 0 3px var(--brass); }
	main { flex: 1; padding: 14px 14px 28px; }
	.dest-lead { margin: 4px 2px 30px; color: var(--ink-2); font-size: 14px; }
	.tally { display: flex; align-items: baseline; gap: 10px; margin: 20px 2px 10px; }
	.tally-l { flex: 1; color: var(--ink-2); font-size: 14px; }

	/* the camera stays a camera in every theme: the scene is a photo, not a surface */
	.camera { display: flex; flex-direction: column; height: 100%; background: #0b0a08; color: #f2ead9; }
	.cam-top { display: flex; align-items: center; gap: 22px; padding: 16px 20px; }
	.cam-top .ble { flex: 1; color: #f2ead9; font-weight: 600; }
	.cam-top :global(.icon-btn) { color: #f2ead9; }
	.scene { position: relative; flex: 1; overflow: hidden; background: #1a1713; }
	.box-edge { position: absolute; left: -10%; right: -10%; top: 30%; bottom: 18%; background: #4d3c27; transform: rotate(-4deg); }
	.sticker { position: absolute; left: 50%; top: 40%; display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: #efece4; color: #15120e; border-radius: 2px; transform: translate(-50%, -50%) rotate(-4deg); font-size: 15px; line-height: 1.05; }
	.finder { position: absolute; left: 50%; top: 40%; width: 220px; height: 150px; transform: translate(-50%, -50%); }
	.c { position: absolute; width: 28px; height: 28px; border: 0 solid #78d49e; }
	.tl { left: 0; top: 0; border-left-width: 4px; border-top-width: 4px; }
	.tr { right: 0; top: 0; border-right-width: 4px; border-top-width: 4px; }
	.bl { left: 0; bottom: 0; border-left-width: 4px; border-bottom-width: 4px; }
	.br { right: 0; bottom: 0; border-right-width: 4px; border-bottom-width: 4px; }
	.pulled { position: absolute; left: 14px; right: 14px; bottom: -8px; align-items: stretch; padding: 12px 16px 30px; animation: pull 520ms cubic-bezier(0.16, 1, 0.3, 1) both; }
	@keyframes pull { from { transform: translateY(100%); } }
	.cam-bottom { min-height: 90px; }
</style>
