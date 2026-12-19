<script lang="ts">
	/**
	 * PROTOTYPE: sheets shared by every variant (bottom sheet on phones, centred dialog when wide):
	 * move picker, scan a spare, the photo fix (M5: photo → AI diff), the sticking list after printing,
	 * and the N-way tag / location merge (pick 2+, survivor and name, confirm, progress, no undo).
	 */
	import { Camera, Upload, Sparkles, Check, X, ScanLine, GitMerge, Search } from 'lucide-svelte';
	import { cp, fmtAid } from './state.svelte';
	import Thumb from './Thumb.svelte';

	const s = $derived(cp.sheet);
	let q = $state('');
	let usedAi = $state<string[]>([]);
	let mergeQ = $state('');
	$effect(() => {
		void s?.kind;
		q = '';
		usedAi = [];
		mergeQ = '';
	});

	const AI: Record<string, { name: string; manufacturer: string; model: string; description: string }> = {
		k2: { name: 'Bento lunch box, blue', manufacturer: 'Monbento', model: 'Original', description: 'Two-tier lunch box with strap' },
		k4: { name: 'AA batteries, 8-pack', manufacturer: 'Varta', model: 'Longlife Power', description: '' },
		k6: { name: 'HDMI cable, 1.5 m', manufacturer: 'Amazon Basics', model: '', description: 'High-speed HDMI 2.0' },
		g2: { name: 'Cordless drill', manufacturer: 'Makita', model: 'DF333D', description: '12 V drill driver' },
		g4: { name: 'Floor bike pump', manufacturer: 'SKS', model: 'Rennkompressor', description: '' },
		g6: { name: 'Spirit level, 60 cm', manufacturer: 'Stabila', model: '70', description: '' },
		o2: { name: 'USB-C cable, 2 m', manufacturer: 'Anker', model: 'PowerLine III', description: '' },
		o6: { name: 'Lightning cable, 1 m', manufacturer: 'Apple', model: '', description: '' },
		a3: { name: 'Gift wrapping paper rolls', manufacturer: '', model: '', description: 'Box of assorted rolls' },
	};
	const ai = $derived(s?.kind === 'photo' ? (AI[s.id] ?? { name: '', manufacturer: '', model: '', description: '' }) : null);
	const photoItem = $derived(s?.kind === 'photo' ? cp.item(s.id) : undefined);

	const mergeAll = $derived(
		s?.kind === 'merge'
			? s.what === 'tags'
				? cp.tags.map((t) => ({ id: t, label: t, n: cp.tagCount(t) }))
				: cp.locs.filter((l) => l.parent).map((l) => ({ id: l.id, label: cp.path(l.id), n: cp.items.filter((i) => i.loc === l.id).length }))
			: [],
	);
	const mergeLabel = (id: string) => mergeAll.find((x) => x.id === id)?.label ?? id;
	const mergeImpact = $derived.by(() => {
		if (s?.kind !== 'merge') return { items: 0, gone: 0, subs: 0 };
		const losers = s.picked.filter((x) => x !== s.survivor);
		const its = s.what === 'tags' ? cp.items.filter((i) => i.tags.some((t) => losers.includes(t))) : cp.items.filter((i) => losers.includes(i.loc));
		return { items: its.length, gone: losers.length, subs: s.what === 'locs' ? cp.locs.filter((l) => l.parent && losers.includes(l.parent)).length : 0 };
	});
</script>

{#if s}
	<div class="fixed inset-0 z-[65] bg-black/60" onclick={() => s.kind !== 'merge' || s.step !== 'run' ? (cp.sheet = null) : null} role="presentation"></div>
	<div class="fixed bottom-0 left-1/2 z-[66] max-h-[85dvh] w-full max-w-lg -translate-x-1/2 overflow-y-auto rounded-t-3xl border-t border-neutral-700 bg-neutral-950 p-4 pb-8 lg:bottom-auto lg:top-1/2 lg:-translate-y-1/2 lg:rounded-3xl lg:border">
		<div class="mx-auto mb-3 h-1 w-10 rounded-full bg-neutral-600 lg:hidden"></div>

		{#if s.kind === 'move'}
			<div class="mb-2 text-h4 text-neutral-100">Move {s.ids.length === 1 ? cp.item(s.ids[0])?.name : `${s.ids.length} items`} to…</div>
			{#if cp.touch}<p class="mb-2 flex items-center gap-2 text-caption text-neutral-400"><ScanLine size={14} /> Scan a location code, or pick:</p>{/if}
			<label class="mb-2 flex items-center gap-2 rounded-xl border border-neutral-700 px-3 py-2"><Search size={16} class="text-neutral-500" /><input bind:value={q} placeholder="Find a location" class="flex-1 bg-transparent text-body-sm text-neutral-100 outline-none" /></label>
			<div class="flex flex-col">
				{#each cp.locs.filter((l) => !cp.inCatchAll(l.id) && cp.path(l.id).toLowerCase().includes(q.toLowerCase())) as l (l.id)}
					<button class="rounded-lg px-3 py-2 text-left text-body-sm text-neutral-200 hover:bg-neutral-800" onclick={() => cp.move(s.ids, l.id)}>{cp.path(l.id)}</button>
				{/each}
			</div>
		{:else if s.kind === 'spare'}
			<div class="mb-3 text-h4 text-neutral-100">Scan a spare asset tag for {cp.item(s.id)?.name}</div>
			<div class="mb-3 flex aspect-video items-center justify-center rounded-2xl bg-neutral-800 text-neutral-500"><ScanLine size={40} /></div>
			<button class="w-full rounded-xl border border-fuchsia-400 py-2 text-body-sm text-fuchsia-300" onclick={() => cp.tagWithSpare(s.id, 1400 + Math.floor(Math.random() * 90))}>Simulate: scan a spare</button>
		{:else if s.kind === 'photo' && photoItem && ai}
			{#if s.step === 'shoot'}
				<div class="mb-3 text-h4 text-neutral-100">Photo of {photoItem.name}</div>
				{#if cp.touch}
					<div class="mb-3 flex aspect-[4/3] items-center justify-center rounded-2xl bg-neutral-800 text-neutral-500"><Camera size={40} /></div>
					<button class="w-full rounded-xl bg-primary-600 py-3 font-medium text-white" onclick={() => cp.addPhoto(photoItem.id)}>Take photo</button>
				{:else}
					<button class="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-neutral-700 py-10 text-neutral-400" onclick={() => cp.addPhoto(photoItem.id)}><Upload size={28} /> Drop a photo, paste (Ctrl+V) or choose a file</button>
				{/if}
			{:else}
				<div class="mb-1 flex items-center gap-3">
					<Thumb id={photoItem.id} size={56} />
					<div>
						<div class="text-h4 text-neutral-100">{photoItem.name}</div>
						<div class="text-caption text-success-400">Photo attached · {photoItem.photos} photo{photoItem.photos > 1 ? 's' : ''}</div>
					</div>
				</div>
				<div class="my-3 flex items-center gap-2 text-caption text-neutral-400"><Sparkles size={14} class="text-primary-400" /> The AI suggests. Take what fits, one field at a time.</div>
				{#each [['name', 'Name'], ['manufacturer', 'Manufacturer'], ['model', 'Model'], ['description', 'Description']] as const as [k, label] (k)}
					{#if ai[k] && ai[k] !== photoItem[k]}
						<div class="mb-2 rounded-xl border border-neutral-800 bg-neutral-900 p-2.5">
							<div class="text-xxs uppercase tracking-widest text-neutral-500">{label}</div>
							<div class="text-caption text-neutral-500 line-through decoration-neutral-600">{photoItem[k] || 'empty'}</div>
							<div class="flex items-center gap-2">
								<span class="flex-1 text-body-sm text-neutral-100">{ai[k]}</span>
								{#if usedAi.includes(k)}
									<span class="flex items-center gap-1 text-caption text-success-400"><Check size={14} /> used</span>
								{:else}
									<button class="rounded-full bg-primary-600 px-3 py-0.5 text-caption text-white" onclick={() => { cp.applyAi(photoItem.id, k, ai[k]); usedAi = [...usedAi, k]; }}>Use</button>
								{/if}
							</div>
						</div>
					{/if}
				{:else}
					<p class="text-body-sm text-neutral-500">Nothing new found.</p>
				{/each}
				<button class="mt-2 w-full rounded-xl border border-neutral-700 py-2 text-body-sm text-neutral-200" onclick={() => (cp.sheet = null)}>Done</button>
			{/if}
		{:else if s.kind === 'sticking'}
			<div class="mb-1 text-h4 text-neutral-100">Stick them on</div>
			<p class="mb-3 text-caption text-neutral-400">Printed in this order, in rows of two. Match each tag to its item.</p>
			<div class="flex flex-col gap-2">
				{#each s.rows as r (r.id)}
					<div class="flex items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900 p-2">
						<Thumb id={r.id} size={52} />
						<div class="min-w-0 flex-1">
							<div class="truncate text-body-sm text-neutral-100">{cp.item(r.id)?.name}</div>
							<div class="truncate text-caption text-neutral-500">{cp.path(cp.item(r.id)?.loc ?? '')}{r.reprint ? ' · reprint' : ''}</div>
						</div>
						<span class="font-mono text-h4 text-neutral-100">{fmtAid(r.aid)}</span>
					</div>
				{/each}
			</div>
			<div class="mt-3 flex gap-2">
				<button class="flex-1 rounded-xl border border-neutral-700 py-2 text-body-sm text-neutral-300">Reprint last row</button>
				<button class="flex-1 rounded-xl bg-primary-600 py-2 text-body-sm font-medium text-white" onclick={() => (cp.sheet = null)}>Done</button>
			</div>
		{:else if s.kind === 'merge'}
			{@const noun = s.what === 'tags' ? 'tag' : 'location'}
			<div class="mb-1 flex items-center gap-2 text-h4 text-neutral-100"><GitMerge size={18} /> Merge {noun}s</div>
			{#if s.step === 'pick'}
				<p class="mb-2 text-caption text-neutral-400">Pick 2 or more {noun}s to merge into one.</p>
				<label class="mb-2 flex items-center gap-2 rounded-xl border border-neutral-700 px-3 py-2"><Search size={16} class="text-neutral-500" /><input bind:value={mergeQ} placeholder="Find a {noun}" class="flex-1 bg-transparent text-body-sm text-neutral-100 outline-none" /></label>
				<div class="flex max-h-72 flex-col overflow-y-auto">
					{#each mergeAll.filter((x) => s.picked.includes(x.id) || x.label.toLowerCase().includes(mergeQ.toLowerCase())) as x (x.id)}
						<label class="flex items-center gap-3 rounded-lg px-2 py-1.5 text-body-sm text-neutral-200 hover:bg-neutral-800">
							<input type="checkbox" checked={s.picked.includes(x.id)} onchange={() => (s.picked = s.picked.includes(x.id) ? s.picked.filter((y) => y !== x.id) : [...s.picked, x.id])} />
							<span class="flex-1">{x.label}</span><span class="text-caption text-neutral-500">{x.n}</span>
						</label>
					{/each}
				</div>
				<button class="mt-3 w-full rounded-xl bg-primary-600 py-2.5 font-medium text-white disabled:opacity-40" disabled={s.picked.length < 2} onclick={() => cp.startMerge(s.what, s.picked)}>Next · {s.picked.length} picked</button>
			{:else if s.step === 'name'}
				<p class="mb-2 text-caption text-neutral-400">Which one stays? The others are merged into it.</p>
				{#each s.picked as id (id)}
					<label class="mb-1 flex items-center gap-3 rounded-xl border px-3 py-2 text-body-sm {s.survivor === id ? 'border-primary-500 bg-primary-500/10 text-neutral-100' : 'border-neutral-800 text-neutral-300'}">
						<input type="radio" checked={s.survivor === id} onchange={() => { s.survivor = id; s.name = s.what === 'tags' ? id : (cp.loc(id)?.name ?? ''); }} />
						<span class="flex-1">{mergeLabel(id)}</span>
						<span class="text-caption text-neutral-500">{mergeAll.find((x) => x.id === id)?.n} items</span>
					</label>
				{/each}
				<button class="mb-2 text-caption text-primary-400" onclick={() => (s.step = 'pick')}>+ Add another {noun}</button>
				<div class="mb-1 text-xxs uppercase tracking-widest text-neutral-500">Final name</div>
				<input bind:value={s.name} class="mb-3 w-full rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-body-sm text-neutral-100" />
				<div class="mb-3 rounded-xl bg-neutral-900 p-3 text-body-sm text-neutral-200">
					{mergeImpact.items} items {s.what === 'tags' ? 'retagged' : 'moved'}{mergeImpact.subs ? `, ${mergeImpact.subs} sub-locations re-parented` : ''}, {mergeImpact.gone} {noun}{mergeImpact.gone > 1 ? 's' : ''} deleted after every item moved.
					<div class="mt-1 text-caption text-warning-400">This can't be undone.</div>
				</div>
				<button class="w-full rounded-xl bg-primary-600 py-2.5 font-medium text-white" onclick={() => cp.runMerge()}>Merge into "{s.name}"</button>
			{:else if s.step === 'run'}
				<p class="mb-2 text-body-sm text-neutral-300">{s.what === 'tags' ? 'Retagging' : 'Moving'} items… {s.progress} of {s.total}</p>
				<div class="h-2 overflow-hidden rounded-full bg-neutral-800"><div class="h-full bg-primary-500 transition-all" style="width:{s.total ? (s.progress / s.total) * 100 : 100}%"></div></div>
				<p class="mt-2 text-caption text-neutral-500">The merged {noun}s are deleted once every item has moved.</p>
			{:else}
				<div class="flex items-center gap-2 text-body-sm text-success-400"><Check size={18} /> Merged {s.picked.length} {noun}s into "{s.name}" · {s.total} items</div>
				<button class="mt-3 w-full rounded-xl border border-neutral-700 py-2 text-body-sm text-neutral-200" onclick={() => { cp.sheet = null; cp.focus = null; }}>Close</button>
			{/if}
		{/if}
		{#if !(s.kind === 'merge' && s.step === 'run')}
			<button class="absolute right-3 top-3 hidden text-neutral-500 lg:block" aria-label="Close" onclick={() => (cp.sheet = null)}><X size={18} /></button>
		{/if}
	</div>
{/if}
