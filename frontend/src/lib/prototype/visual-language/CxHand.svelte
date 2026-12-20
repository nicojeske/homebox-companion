<script lang="ts">
	/**
	 * PROTOTYPE C·Card in hand: one card at a time. Home holds the most urgent cards fanned in the hand and lays
	 * recent cards out on the desk; the item card turns over (front: identity and status, back: details);
	 * problems are slips tucked into the card; scans type themselves onto the card in hand.
	 */
	import { Truck, Layers, Printer, Search, Sparkles, Camera, Undo2, Loader, GitCompare, ChevronRight, RotateCw } from 'lucide-svelte';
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
	let turned = $state(false);
	let fanFront = $state<'loans' | 'cleanup'>('loans');
	let slipOpen = $state(false);
	const inHand = $derived(ps.log.find((r) => r.status !== 'undone' && r.note !== 'already here'));
	const earlier = $derived(ps.log.filter((r) => r !== inHand));
</script>

{#snippet photo(it: (typeof ITEMS)[number], size: number)}
	{@const Icon = it.icon}
	<span class="photo" style="width:{size}px;height:{size}px;--h:{it.hue}"><Icon size={Math.round(size * 0.5)} strokeWidth={1.6} /></span>
{/snippet}

{#snippet typed(text: string)}<span class="typein" style="--n:{text.length}">{text}</span>{/snippet}

<div class="cx hand" class:task={screen === 'move'}>
	{#key ps.flashKey}{#if ps.flash}<div class="flash {ps.flash}"></div>{/if}{/key}

	{#if screen === 'home'}
		<CxHeader title="Home" />
		<main>
			<label class="search"><Search size={18} strokeWidth={2} /><span>Search the catalogue</span><kbd>/</kbd></label>

			<div class="fan">
				<button class="icard fc cleanup" class:front={fanFront === 'cleanup'} onclick={() => (fanFront = 'cleanup')}>
					<span class="head"><b>Cleanup</b><span class="kind">Basement 5 · Office 4 · 3 more</span></span>
					<span class="num">12</span><span class="sub">problems to fix · walk a room or work at the desk</span>
					<span class="rod"></span>
				</button>
				<button class="icard fc loans" class:front={fanFront === 'loans'} onclick={() => (fanFront = 'loans')}>
					<span class="head"><b>Loans</b><span class="kind">1 of 3 overdue</span></span>
					<div class="loan-line">{@render photo(drill, 44)}<span><span class="typed ln-name">Bosch cordless drill</span><span class="sub">with Jonas · due back 1 Dec</span></span></div>
					<span class="stamp overdue fan-stamp">Overdue · 19 days</span>
					<span class="rod"></span>
				</button>
			</div>
			<p class="fan-hint">Tap the card behind to bring it forward</p>

			<div class="shorts">
				<button><Truck size={18} strokeWidth={2} /> Move things</button>
				<button><Layers size={18} strokeWidth={2} /> Scan a shelf</button>
				<button><Printer size={18} strokeWidth={2} /> Print tags<em class="typed">next {NEXT_TAG}</em></button>
			</div>

			<h2 class="sec">Recently added</h2>
			<div class="desk">
				{#each [item('hdmi'), item('tent'), item('phones')] as it, i (it.id)}
					<button class="mini" style="--r:{[-2, 1.5, -1][i]}deg">
						<span class="callno" class:auto={it.tag.startsWith('999')}>{it.tag}</span>
						{@render photo(it, 64)}
						<span class="typed m-name">{it.name}</span>
						<span class="m-sub">{it.path.at(-1)}</span>
					</button>
				{/each}
			</div>

			<h2 class="sec">Recent places</h2>
			<div class="places">
				{#each [['Basement', 'Shelf B'], ['Office', 'Cable box'], ['Garage', 'Wall rack']] as p (p.join())}
					<button class="ptab"><small>{p[0]}</small>{p[1]}</button>
				{/each}
			</div>
		</main>
		<CxTabs active="home" />
	{:else if screen === 'item'}
		<CxHeader title="Item" back />
		<main>
			<div class="flipper" class:turned>
				<article class="icard side frontside" class:withdrawn={st === 'gone'} aria-hidden={turned}>
					<span class="head"><span class="callno lg">{drill.tag}</span><span class="kind">Tools · Power tools</span></span>
					<div class="hero">{@render photo(drill, 150)}</div>
					<h2 class="typed name">{drill.name}</h2>
					<div class="path"><a href="#loc">Home</a><ChevronRight size={13} /><a href="#loc">Basement</a><ChevronRight size={13} /><a href="#loc">Workbench</a></div>
					<div class="strip">{@render photo(drill, 34)}{@render photo(item('wrench'), 34)}<button class="addp" aria-label="Add photo"><Camera size={15} strokeWidth={2} /></button></div>
					{#if st !== 'home'}<span class="stamp {st} onbig">{st === 'gone' ? 'Withdrawn · sold' : st === 'overdue' ? 'Overdue · 19 days' : 'Due 1 Dec 2026'}</span>{/if}
					<button class="turn" onclick={() => (turned = true)}><RotateCw size={15} strokeWidth={2} /> Details</button>
					<span class="rod"></span>
				</article>
				<article class="icard side backside" aria-hidden={!turned}>
					<span class="head"><span class="callno lg">{drill.tag}</span><span class="kind">back of card</span></span>
					<div class="kv"><span>Asset tag</span><b>{drill.tag}</b><button class="btn-text">Reprint</button></div>
					<div class="kv"><span>Tags</span><span class="tags"><em>Tools</em><em>Power tools</em></span></div>
					<div class="kv"><span>Manufacturer</span><b>Bosch</b></div>
					<div class="kv"><span>Model</span><b>GSR 18V-55</b></div>
					<div class="kv"><span>Purchased from</span><b>Hornbach</b></div>
					<div class="adds"><button>+ Serial</button><button>+ Price</button><button>+ Notes</button><button>+ Barcode</button></div>
					<button class="chip faint fill"><Sparkles size={14} strokeWidth={2} /> Fill empty fields from photos</button>
					<button class="turn" onclick={() => (turned = false)}><RotateCw size={15} strokeWidth={2} /> Front</button>
					<span class="rod"></span>
				</article>
				{#if st !== 'gone'}
					<button class="tucked" class:open={slipOpen} onclick={() => (slipOpen = !slipOpen)}>Needs a look · 1</button>
				{/if}
			</div>

			{#if slipOpen && st !== 'gone'}
				<div class="flag">
					<p>Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox</p>
					<div class="row"><button class="btn-line"><GitCompare size={15} strokeWidth={2} /> Compare</button><button class="btn-text">Not a duplicate</button></div>
				</div>
			{/if}

			<div class="chips">
				<button class="chip">Move</button>
				{#if !lentish}<button class="chip">Lend…</button>{/if}
				{#if st !== 'gone'}<button class="chip">Gone…</button>{/if}
			</div>

			{#if lentish}
				<div class="slip {st} gap"><p>With <b>Jonas</b> since 12 Nov · due back 1 Dec{#if st === 'overdue'}<span class="late-t"> · 19 days overdue</span>{/if}</p><button class="btn-brass">Returned</button></div>
			{:else if st === 'gone'}
				<div class="slip gap"><p>Sold, 19 Dec 2026</p><button class="btn-brass">Not gone after all</button></div>
			{/if}
			<div class="iso"><button class="danger">Delete item</button></div>
		</main>
	{:else if screen === 'move'}
		<CxHeader title="Move things" back />
		<div class="taskbar"><span>Moving: scans go to this task</span><button>Done</button></div>
		<main>
			<button class="dest-line"><span>Filing into</span><b class="typed">Basement › Shelf B</b><em>tap to change</em></button>
			{#if inHand}
				{#key inHand.id}
					<article class="icard inhand" class:fresh={inHand.fresh}>
						<span class="head"><span class="callno lg">{inHand.item.tag}</span><span class="kind">{inHand.status === 'queued' ? 'moving…' : 'just filed'}</span></span>
						<div class="ih-main">
							{@render photo(inHand.item, 64)}
							<div class="ih-text">
								<h2 class="typed name sm">{@render typed(inHand.item.name)}</h2>
								<span class="ih-to">→ {@render typed('Shelf B')}</span>
								<span class="sub">{inHand.status === 'queued' ? '' : inHand.note}</span>
							</div>
						</div>
						{#if inHand.status === 'done'}<button class="btn-line undo-big" onclick={() => ps.undo(inHand)}><Undo2 size={15} strokeWidth={2} /> Undo</button>{/if}
						<span class="rod"></span>
					</article>
				{/key}
			{/if}
			<h2 class="sec">Earlier · {moved} filed this session</h2>
			<div class="ledger">
				{#each earlier as r (r.id)}
					<div class="lrow" class:undone={r.status === 'undone'}>
						<span class="typed l-name">{r.item.name}</span>
						<span class="l-sub">{#if r.status === 'queued'}<Loader size={11} class="spin" />{:else}{r.note}{/if}</span>
						{#if r.status === 'done' && r.note !== 'already here'}<button class="btn-text" onclick={() => ps.undo(r)}>Undo</button>{/if}
					</div>
				{/each}
			</div>
			<button class="camrow"><Camera size={18} strokeWidth={2} /> Camera off · BLE scanner only</button>
		</main>
		{#if ps.toast}<div class="toast"><span>{ps.toast.text}</span><button>{ps.toast.action}</button></div>{/if}
		<CxTabs />
	{:else}
		<CxCamera>
			{#snippet result()}
				<article class="icard held">
					<span class="head"><span class="callno lg">{@render typed(ps.scanRead!.tag)}</span><span class="kind">opening…</span></span>
					<div class="ih-main">{@render photo(ps.scanRead!, 52)}<div class="ih-text"><h2 class="typed name sm">{@render typed(ps.scanRead!.name)}</h2><span class="sub">{ps.scanRead!.path.join(' › ')}</span></div></div>
					<span class="rod"></span>
				</article>
			{/snippet}
		</CxCamera>
	{/if}
</div>

<style>
	/* home: two cards fanned in the hand */
	.fan { position: relative; height: 196px; margin-top: 18px; }
	.fc { position: absolute; left: 8px; right: 8px; top: 0; height: 172px; transition: transform 380ms cubic-bezier(0.16, 1, 0.3, 1), filter 380ms; }
	.fc:not(.front) { transform: translate(14px, -6px) rotate(4deg); filter: brightness(0.7); z-index: 0; }
	.fc.front { transform: rotate(-1.5deg); z-index: 1; }
	.num { font-size: 46px; line-height: 1; font-weight: 800; letter-spacing: -0.03em; margin-top: 12px; }
	.sub { display: block; color: var(--ink-2); font-size: 13px; line-height: 1.3; }
	.kind { font-size: 12px; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.loan-line { display: flex; align-items: center; gap: 12px; margin-top: 14px; }
	.ln-name { display: block; font-size: 17px; font-weight: 700; }
	.fan-stamp { position: absolute; right: 14px; bottom: 28px; }
	.fan-hint { margin: 0 2px; font-size: 12px; color: var(--ink-3); text-align: center; }
	.shorts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 18px; }
	.shorts button { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 12px; min-height: 80px; background: var(--card); border: 1px solid var(--card-edge); border-radius: 4px; font-weight: 700; font-size: 14px; line-height: 1.2; text-align: left; }
	.shorts em { font-style: normal; font-size: 11px; color: var(--ink-2); font-weight: 400; white-space: nowrap; }
	.desk { display: flex; gap: 10px; overflow-x: auto; padding: 6px 2px 12px; scrollbar-width: none; }
	.mini { flex: 0 0 120px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 8px 10px 12px; background: var(--card); border: 1px solid var(--card-edge); border-radius: 3px; text-align: left; transform: rotate(var(--r)); box-shadow: 0 4px 10px rgba(0, 0, 0, 0.4); }
	.mini .callno { padding-bottom: 4px; width: 100%; border-bottom: 1.5px solid var(--redrule); }
	.m-name { font-weight: 700; font-size: 13px; line-height: 1.2; }
	.m-sub { font-size: 11.5px; color: var(--ink-2); }
	.places { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
	.ptab { display: flex; flex-direction: column; align-items: flex-start; padding: 8px 12px 10px; background: var(--card); border: 1px solid var(--card-edge); border-radius: 8px 8px 2px 2px; font-weight: 700; font-size: 14px; line-height: 1.2; text-align: left; }
	.ptab small { font-weight: 400; font-size: 12px; color: var(--ink-2); }

	/* item: the card turns over */
	.flipper { position: relative; display: grid; perspective: 1400px; margin-top: 20px; }
	.side { grid-area: 1 / 1; backface-visibility: hidden; transition: transform 560ms cubic-bezier(0.16, 1, 0.3, 1); }
	.backside { transform: rotateY(180deg); }
	.turned .frontside { transform: rotateY(-180deg); }
	.turned .backside { transform: rotateY(0); }
	.hero { display: flex; justify-content: center; padding: 14px 0 12px; }
	.name { margin: 0 0 6px; font-size: 22px; line-height: 1.15; }
	.name.sm { font-size: 17px; margin: 0; }
	.withdrawn .name { text-decoration: line-through; color: var(--ink-2); }
	.callno.lg { font-size: 17px; }
	.strip { display: flex; gap: 8px; margin-top: 12px; }
	.addp { display: grid; place-items: center; width: 34px; height: 34px; border: 1.5px dashed var(--ink-3); border-radius: 3px; color: var(--ink-2); }
	.onbig { position: absolute; right: 14px; top: 140px; }
	.turn { position: absolute; right: 12px; bottom: 22px; display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px; border: 1.5px solid var(--brass); border-radius: 6px; color: var(--brass); font-weight: 700; font-size: 13px; }
	.backside { padding-bottom: 70px; }
	.backside .kv:first-of-type { margin-top: 8px; }
	.fill { margin-top: 12px; }
	.tucked { position: absolute; top: -30px; right: 18px; padding: 7px 12px 22px; background: #f0e3b4; color: #2a2112; border-radius: 2px; font-weight: 800; font-size: 12.5px; transform: rotate(3deg); box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4); z-index: -1; transition: transform 300ms cubic-bezier(0.16, 1, 0.3, 1); }
	.tucked.open { transform: rotate(3deg) translateY(-6px); }
	.flag { margin-top: 12px; padding: 12px 14px; background: #f0e3b4; color: #2a2112; border-radius: 2px; }
	.flag p { margin: 0 0 8px; }
	.flag .btn-line { color: #6d4f10; border-color: #6d4f10; }
	.flag .btn-text { color: #6d4f10; }
	.row { display: flex; gap: 14px; align-items: center; }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
	.gap { margin-top: 16px; }
	.iso { margin-top: 44px; padding-top: 14px; border-top: 1px solid var(--card-edge); }

	/* move: the card in hand types itself, earlier cards become a ledger */
	.dest-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 10px; width: 100%; padding: 12px 14px; border: 2px solid var(--brass); border-radius: 6px; background: color-mix(in oklab, var(--brass) 14%, var(--oak)); text-align: left; }
	.dest-line span { color: var(--ink-2); font-size: 14px; }
	.dest-line b { font-size: 20px; }
	.dest-line em { margin-left: auto; font-style: normal; font-size: 12px; color: var(--ink-3); }
	.inhand { margin-top: 18px; padding-bottom: 28px; transform: rotate(-1deg); }
	.inhand.fresh { animation: lift 480ms cubic-bezier(0.16, 1, 0.3, 1); }
	@keyframes lift { from { transform: translateY(30px) rotate(2deg); opacity: 0; } }
	.ih-main { display: flex; gap: 14px; align-items: center; margin-top: 12px; }
	.ih-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
	.ih-to { font-family: 'Courier Prime', monospace; font-size: 18px; font-weight: 700; color: var(--brass); }
	.undo-big { position: absolute; right: 12px; bottom: 22px; }
	.ledger { border-top: 1px solid var(--ruled); }
	.lrow { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 10px; min-height: 40px; border-bottom: 1px solid var(--ruled); font-size: 13.5px; }
	.lrow.undone { opacity: 0.45; }
	.lrow.undone .l-name { text-decoration: line-through; }
	.l-name { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.l-sub { font-size: 12px; color: var(--ink-2); white-space: nowrap; }
	.camrow { margin-top: 18px; }

	/* scan: the card in hand, typed in */
	.held { position: absolute; left: 18px; right: 18px; bottom: 18px; transform: rotate(-1.5deg); animation: lift 460ms cubic-bezier(0.16, 1, 0.3, 1) both; }
	@media (prefers-reduced-motion: reduce) { .side, .fc { transition: none; } .inhand.fresh, .held { animation: none; } }
</style>
