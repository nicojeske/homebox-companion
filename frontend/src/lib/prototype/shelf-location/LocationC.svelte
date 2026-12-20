<script lang="ts">
	/**
	 * PROTOTYPE location page C, "Visual tiles": a hero card (path, name, stat tiles, big actions,
	 * gear for settings), sub-locations as tiles with a mosaic of their item photos, and the items as
	 * a photo grid with an "Include sub-locations" switch. Rename / Move / Delete / catch-all live in
	 * one settings sheet. Desktop: grid | detail.
	 */
	import { Plus, Layers, ArrowRightLeft, Settings2, ChevronRight, Check, Handshake, Archive, Brush, Inbox } from 'lucide-svelte';
	import { ps, fmtAid, isTagged } from './state.svelte';
	import Thumb from './Thumb.svelte';
	import LocParts from './LocParts.svelte';

	const here = $derived(ps.loc(ps.locId)!);
	const subs = $derived(ps.children(ps.locId));
	const list = $derived(ps.itemsIn(ps.locId, ps.nested));
	const everything = $derived(ps.itemsIn(ps.locId, true, false));
	const stats = $derived([
		{ label: 'items', n: everything.length },
		{ label: 'lent out', n: everything.filter((i) => i.state === 'lent').length, warn: true },
		{ label: 'gone', n: ps.goneCount(ps.locId, true), dim: true, go: () => (ps.showGone = !ps.showGone) },
		{ label: 'to fix', n: everything.reduce((n, i) => n + (i.problems ?? 0), 0), warn: true },
	]);
	let timer: ReturnType<typeof setTimeout> | undefined;
</script>

{#if here}
	<div class="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
		<div>
			<div class="mb-5 rounded-2xl border border-neutral-800 bg-gradient-to-br from-neutral-900 to-neutral-950 p-4">
				<div class="mb-1 flex items-center gap-2">
					<nav class="flex flex-1 flex-wrap items-center gap-1 text-caption text-neutral-500">
						{#each ps.chain(ps.locId).slice(0, -1) as l, i (l.id)}{#if i}<ChevronRight size={12} />{/if}<button class="hover:text-neutral-200" onclick={() => ps.openLoc(l.id)}>{l.name}</button>{/each}
					</nav>
					<button class="rounded-full p-1.5 text-neutral-400 hover:bg-neutral-800" aria-label="Location settings" onclick={() => (ps.sheet = 'settings')}><Settings2 size={18} /></button>
				</div>
				<h2 class="mb-3 text-h1 text-neutral-100">{here.name}</h2>
				<div class="mb-4 grid grid-cols-4 gap-2">
					{#each stats as s (s.label)}
						<button class="rounded-xl bg-neutral-800/60 px-2 py-2 text-center" onclick={() => s.go?.()}>
							<span class="block text-h3 {s.n && s.warn ? 'text-warning-300' : s.dim ? 'text-neutral-500' : 'text-neutral-100'}">{s.n}</span>
							<span class="block text-xxs text-neutral-500">{s.label}{s.go && ps.showGone ? ' · shown' : ''}</span>
						</button>
					{/each}
				</div>
				<div class="grid gap-2 {ps.touch ? 'grid-cols-3' : 'grid-cols-1'}">
					<span class="flex flex-col items-center gap-1 rounded-xl bg-primary-600 py-2.5 text-caption font-medium text-white"><Plus size={20} /> Add here</span>
					{#if ps.touch}
						<button class="flex flex-col items-center gap-1 rounded-xl bg-neutral-800 py-2.5 text-caption text-neutral-100" onclick={() => ps.startOnboarding(ps.locId)}><Layers size={20} /> Scan a shelf</button>
						<span class="flex flex-col items-center gap-1 rounded-xl bg-neutral-800 py-2.5 text-caption text-neutral-100"><ArrowRightLeft size={20} /> Move here</span>
					{/if}
				</div>
			</div>

			{#if subs.length}
				<div class="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
					{#each subs as s (s.id)}
						{@const its = ps.itemsIn(s.id, true, false)}
						<button class="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900 text-left hover:border-neutral-600" onclick={() => ps.openLoc(s.id)}>
							<div class="grid aspect-[2/1] grid-cols-4 gap-px bg-neutral-800">
								{#each Array(4) as _, k (k)}
									{#if its[k]}<span style="background:linear-gradient(135deg,hsl({its[k].hue} 45% 45%),hsl({(its[k].hue + 40) % 360} 40% 25%))"></span>{:else}<span class="bg-neutral-900"></span>{/if}
								{/each}
							</div>
							<div class="flex items-center gap-1.5 px-3 py-2">
								{#if s.catchAll}<Inbox size={14} class="text-warning-400" />{/if}
								<span class="flex-1 truncate text-body-sm font-medium text-neutral-100">{s.name}</span>
								<span class="text-caption text-neutral-500">{its.length || 'empty'}</span>
							</div>
						</button>
					{/each}
				</div>
			{/if}

			<div class="mb-3 flex items-center gap-3">
				<label class="flex flex-1 items-center gap-2 text-body-sm text-neutral-300"><input type="checkbox" bind:checked={ps.nested} /> Include sub-locations</label>
				{#if ps.touch}<button class="text-caption text-primary-400" onclick={() => (ps.selecting ? ps.clearSel() : (ps.selecting = true))}>{ps.selecting ? 'Cancel' : 'Select'}</button>{:else}<button class="text-caption text-primary-400" onclick={() => ps.selectAll(list.map((i) => i.id))}>Select all</button>{/if}
			</div>
			{#if list.length}
				<div class="grid grid-cols-3 gap-2 sm:grid-cols-4">
					{#each list as i (i.id)}
						{@const sel = ps.sel.has(i.id)}
						<button
							class="group relative text-left {i.state === 'gone' ? 'opacity-50' : ''}"
							onpointerdown={() => ps.touch && (timer = setTimeout(() => ps.toggleSel(i.id), 450))}
							onpointerup={() => clearTimeout(timer)}
							onpointerleave={() => clearTimeout(timer)}
							onclick={() => (ps.selecting ? ps.toggleSel(i.id) : (ps.detail = i.id))}
						>
							<Thumb hue={i.hue} size={200} none={!i.photos} cls="!w-full !h-auto aspect-square {ps.detail === i.id ? 'ring-2 ring-primary-500' : ''}" />
							{#if ps.selecting || sel || !ps.touch}
								<span class="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full border-2 {sel ? 'border-primary-400 bg-primary-600 text-white' : 'border-white/70 bg-black/30'} {!ps.selecting && !ps.touch && !sel ? 'opacity-0 group-hover:opacity-100' : ''}" role="presentation" onclick={(e) => { e.stopPropagation(); ps.toggleSel(i.id); }}>{#if sel}<Check size={12} />{/if}</span>
							{/if}
							{#if i.state === 'lent'}<span class="absolute right-1.5 top-1.5 rounded-full p-1 {i.overdue ? 'bg-error-600' : 'bg-warning-500'} text-black"><Handshake size={12} /></span>{/if}
							{#if i.state === 'gone'}<span class="absolute right-1.5 top-1.5 rounded-full bg-neutral-700 p-1 text-neutral-200"><Archive size={12} /></span>{/if}
							{#if i.problems}<span class="absolute bottom-7 right-1.5 flex items-center gap-0.5 rounded-full bg-black/70 px-1.5 text-xxs text-warning-300"><Brush size={10} />{i.problems}</span>{/if}
							<span class="mt-1 block truncate text-caption text-neutral-200">{i.name}</span>
							<span class="block truncate font-mono text-xxs text-neutral-600">{isTagged(i.aid) ? fmtAid(i.aid) : 'no tag'}{ps.nested && i.loc !== ps.locId ? ` · ${ps.loc(i.loc)?.name}` : ''}</span>
						</button>
					{/each}
				</div>
			{:else}
				<div class="rounded-xl border border-dashed border-neutral-800 p-6 text-center text-body-sm text-neutral-500">{ps.isEmpty(here.id) ? 'Empty. Delete it from the settings (gear).' : 'Nothing directly here. Tick "Include sub-locations".'}</div>
			{/if}
		</div>
		<div class="hidden lg:block"><div class="sticky top-5"><LocParts part="detail" /></div></div>
	</div>
{/if}
