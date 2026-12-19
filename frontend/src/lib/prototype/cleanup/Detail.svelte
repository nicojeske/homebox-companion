<script lang="ts">
	/**
	 * PROTOTYPE: the detail for whatever is focused. Desktop: the right pane. Phone: a pushed screen.
	 * Item → its card and every open problem fixed in place (the item page's "Needs a look", reused).
	 * Likely duplicate → compare side by side. Shared asset ID → pick the carrier. Tags / locations →
	 * the group with merge, rename and delete.
	 */
	import { CircleCheck, EyeOff, GitMerge, Pencil, Trash2, X, ScanLine } from 'lucide-svelte';
	import { cp, KIND, fmtAid, isTagged, type Item } from './state.svelte';
	import Thumb from './Thumb.svelte';
	import ProblemFix from './ProblemFix.svelte';

	const f = $derived(cp.focus);
	const p = $derived(f?.kind === 'problem' ? cp.problem(f.key) : undefined);
	const itemId = $derived(f?.kind === 'item' ? f.id : p && ['notTagged', 'noPhoto', 'catchAll', 'vague'].includes(p.kind) ? p.itemIds[0] : undefined);
	const item = $derived(itemId ? cp.item(itemId) : undefined);

	// compare state
	let keeping = $state<string | null>(null);
	let aidFrom = $state<string>('');
	$effect(() => {
		void f;
		keeping = null;
	});
	const FIELDS: [string, (i: Item) => string][] = [
		['Name', (i) => i.name],
		['Location', (i) => cp.path(i.loc)],
		['Asset ID', (i) => (isTagged(i.aid) ? fmtAid(i.aid) : 'not tagged')],
		['Barcode', (i) => i.barcode ?? ''],
		['Manufacturer', (i) => i.manufacturer ?? ''],
		['Model', (i) => i.model ?? ''],
		['Serial', (i) => i.serial ?? ''],
		['Tags', (i) => i.tags.join(', ')],
		['Photos', (i) => String(i.photos)],
	];
	let renameKey = $state<string | null>(null);
	let renameVal = $state('');
</script>

{#if !f}
	<div class="flex h-full min-h-60 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-neutral-800 p-6 text-center text-body-sm text-neutral-500">
		Pick something on the left to fix it here.
	</div>
{:else if item}
	{@const probs = cp.itemProblems(item.id)}
	<div class="flex flex-col gap-4">
		<div class="flex gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-3">
			<Thumb id={item.id} size={72} />
			<div class="min-w-0 flex-1">
				<div class="text-body font-semibold text-neutral-100">{item.name}</div>
				<div class="text-caption text-neutral-400">{cp.path(item.loc)}</div>
				<div class="mt-1 font-mono text-caption {isTagged(item.aid) ? 'text-neutral-300' : 'text-neutral-600'}">{isTagged(item.aid) ? fmtAid(item.aid) : `${fmtAid(item.aid)} · automatic, not tagged`}</div>
				{#if item.state === 'lent'}<span class="mt-1 inline-block rounded-full bg-warning-500/15 px-2 text-xxs text-warning-300">Lent to {item.lentTo}</span>{/if}
			</div>
			{#if cp.wide}<button class="self-start text-neutral-500" aria-label="Close" onclick={() => (cp.focus = null)}><X size={18} /></button>{/if}
		</div>
		{#if item.state === 'gone'}
			<p class="text-body-sm text-neutral-500">Gone items are never flagged.</p>
		{:else if !probs.length}
			<div class="flex items-center gap-2 rounded-2xl border border-success-500/30 bg-success-500/10 p-4 text-body-sm text-success-400"><CircleCheck size={18} /> Nothing to fix on this item.</div>
		{:else}
			<div class="text-xxs font-semibold uppercase tracking-widest text-neutral-500">Needs a look · {probs.filter((x) => !cp.isDismissed(x)).length}</div>
			{#each probs as pr (pr.key)}
				<div class="rounded-2xl border p-3 {pr.key === p?.key ? 'border-warning-500/60 bg-warning-500/5' : 'border-neutral-800 bg-neutral-900'}">
					<div class="mb-1 text-body-sm font-semibold text-neutral-100">{KIND[pr.kind].one}{pr.why && pr.kind !== 'duplicate' ? ` · ${pr.why}` : ''}</div>
					<div class="mb-2 text-caption text-neutral-500">{pr.kind === 'duplicate' ? `with ${pr.itemIds.filter((x) => x !== item.id).map((x) => cp.item(x)?.name).join(', ')} · ${pr.why}` : KIND[pr.kind].blurb}</div>
					<ProblemFix p={pr} size="lg" showLabel={false} />
				</div>
			{/each}
		{/if}
		{#if cp.walking && cp.touch}
			<p class="flex items-center gap-2 text-caption text-warning-300"><ScanLine size={14} /> Scan the next item's tag to jump to it.</p>
		{/if}
	</div>
{:else if p?.kind === 'duplicate'}
	{@const [a, b] = p.itemIds.map((x) => cp.item(x)!)}
	<div class="flex flex-col gap-3">
		<div class="flex items-start gap-2">
			<div class="flex-1">
				<div class="text-body font-semibold text-neutral-100">Likely duplicate</div>
				<div class="text-caption text-neutral-400">{p.why}. Keep one: it takes over what the other has and it lacks, then the other is deleted.</div>
			</div>
			{#if cp.wide}<button class="text-neutral-500" aria-label="Close" onclick={() => (cp.focus = null)}><X size={18} /></button>{/if}
		</div>
		<div class="grid grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-1.5 rounded-2xl border border-neutral-800 bg-neutral-900 p-3 text-body-sm">
			<span></span>
			<div class="flex flex-col items-start gap-1"><Thumb id={a.id} size={cp.wide ? 96 : 64} /></div>
			<div class="flex flex-col items-start gap-1"><Thumb id={b.id} size={cp.wide ? 96 : 64} /></div>
			{#each FIELDS as [label, get] (label)}
				{@const va = get(a)}
				{@const vb = get(b)}
				{@const diff = va !== vb}
				<span class="text-caption text-neutral-500">{label}</span>
				<span class="break-words {diff ? 'text-warning-200' : 'text-neutral-300'} {!va ? 'text-neutral-600' : ''}">{va || '—'}</span>
				<span class="break-words {diff ? 'text-warning-200' : 'text-neutral-300'} {!vb ? 'text-neutral-600' : ''}">{vb || '—'}</span>
			{/each}
			<span></span>
			{#each [a, b] as side (side.id)}
				<button class="mt-2 rounded-xl py-2 text-body-sm font-medium {keeping === side.id ? 'bg-primary-500 text-white' : 'bg-primary-600 text-white hover:bg-primary-500'}" onclick={() => { keeping = side.id; aidFrom = isTagged(side.aid) ? side.id : (isTagged(a.aid) ? a.id : b.id); }}>Keep this one</button>
			{/each}
		</div>
		{#if keeping}
			{@const keep = keeping === a.id ? a : b}
			{@const other = keeping === a.id ? b : a}
			{@const gains = FIELDS.filter(([l, g]) => ['Barcode', 'Manufacturer', 'Model', 'Serial'].includes(l) && !g(keep) && g(other)).map(([l]) => l)}
			<div class="rounded-2xl border border-primary-500/40 bg-primary-500/5 p-3 text-body-sm text-neutral-200">
				<div class="mb-2">Keep <b>{keep.name}</b>{gains.length || other.photos ? `, copy ${[...gains, ...(other.photos ? [`${other.photos} photo${other.photos > 1 ? 's' : ''}`] : [])].join(', ')} from ${other.name}` : ''}, then <b class="text-error-400">delete {other.name}</b>.</div>
				{#if isTagged(a.aid) && isTagged(b.aid)}
					<div class="mb-2 text-caption text-neutral-400">Both are tagged. Which asset ID stays? The other tag becomes a spare asset tag.</div>
					<div class="mb-2 flex gap-2">
						{#each [a, b] as s (s.id)}
							<button class="rounded-full px-3 py-1 font-mono text-caption {aidFrom === s.id ? 'bg-primary-600 text-white' : 'border border-neutral-700 text-neutral-300'}" onclick={() => (aidFrom = s.id)}>{fmtAid(s.aid)}</button>
						{/each}
					</div>
				{/if}
				<div class="flex items-center gap-2">
					<button class="rounded-xl bg-primary-600 px-4 py-2 font-medium text-white" onclick={() => cp.keepDuplicate(p.key, keep.id, aidFrom)}>Keep and delete the other</button>
					<button class="text-caption text-neutral-400" onclick={() => (keeping = null)}>Cancel</button>
					<span class="flex-1 text-right text-xxs text-neutral-500">No undo</span>
				</div>
			</div>
		{/if}
		<button class="flex items-center justify-center gap-2 rounded-xl border border-neutral-700 py-2 text-body-sm text-neutral-200" onclick={() => { cp.dismiss([p.key], 'Not duplicates: they won\'t be paired again'); cp.focus = null; }}><EyeOff size={16} /> Not duplicates</button>
	</div>
{:else if p?.kind === 'sharedId'}
	{@const its = p.itemIds.map((x) => cp.item(x)!)}
	<div class="flex flex-col gap-3">
		<div class="flex items-start gap-2">
			<div class="flex-1">
				<div class="text-body font-semibold text-neutral-100">Shared asset ID <span class="font-mono">{p.title}</span></div>
				<div class="text-caption text-neutral-400">{its.length} items hold this number, but only one carries the printed tag. Find the tag and pick the item it's stuck on. The others lose the number and count as not tagged.</div>
			</div>
			{#if cp.wide}<button class="text-neutral-500" aria-label="Close" onclick={() => (cp.focus = null)}><X size={18} /></button>{/if}
		</div>
		{#each its as it (it.id)}
			<div class="flex items-center gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-3">
				<Thumb id={it.id} size={48} />
				<div class="min-w-0 flex-1">
					<div class="text-body-sm font-medium text-neutral-100">{it.name}</div>
					<div class="truncate text-caption text-neutral-400">{cp.path(it.loc)}</div>
				</div>
				<button class="rounded-xl bg-primary-600 px-3 py-2 text-caption font-medium text-white" onclick={() => { cp.carrier(Number(p.title.replace('-', '')), it.id); cp.focus = null; }}>Tag is on this one</button>
			</div>
		{/each}
		{#if cp.touch}<p class="flex items-center gap-2 text-caption text-neutral-500"><ScanLine size={14} /> Scanning {p.title} can't tell them apart: it's the same number. Look at the items.</p>{/if}
	</div>
{:else if p?.kind === 'tags'}
	<div class="flex flex-col gap-3">
		<div class="flex items-start gap-2">
			<div class="flex-1">
				<div class="text-body font-semibold text-neutral-100">{p.tagNames!.length > 1 ? 'Near-duplicate tags' : 'Unused tag'}</div>
				<div class="text-caption text-neutral-400">{p.sub}</div>
			</div>
			{#if cp.wide}<button class="text-neutral-500" aria-label="Close" onclick={() => (cp.focus = null)}><X size={18} /></button>{/if}
		</div>
		{#each p.tagNames! as t (t)}
			<div class="flex items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-900 px-3 py-2">
				{#if renameKey === t}
					<form class="flex flex-1 gap-1.5" onsubmit={(e) => { e.preventDefault(); cp.tags = cp.tags.map((x) => (x === t ? renameVal : x)); for (const i of cp.items) i.tags = i.tags.map((x) => (x === t ? renameVal : x)); renameKey = null; }}>
						<input bind:value={renameVal} class="flex-1 rounded-lg border border-primary-500 bg-neutral-950 px-2 py-1 text-body-sm text-neutral-100" />
						<button class="rounded-lg bg-primary-600 px-3 text-caption text-white">Save</button>
					</form>
				{:else}
					<span class="flex-1 text-body-sm text-neutral-100">{t}</span>
					<span class="text-caption text-neutral-500">{cp.tagCount(t)} items</span>
					<button class="p-1 text-neutral-400" aria-label="Rename" onclick={() => { renameKey = t; renameVal = t; }}><Pencil size={15} /></button>
					<button class="p-1 text-neutral-400" aria-label="Delete" onclick={() => cp.deleteTag(t)}><Trash2 size={15} /></button>
				{/if}
			</div>
		{/each}
		<div class="flex flex-wrap gap-2">
			{#if p.tagNames!.length > 1}
				<button class="flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2 text-body-sm font-medium text-white" onclick={() => cp.startMerge('tags', p.tagNames!)}><GitMerge size={16} /> Merge these {p.tagNames!.length}</button>
			{/if}
			<button class="rounded-xl border border-neutral-700 px-4 py-2 text-body-sm text-neutral-200" onclick={() => cp.startMerge('tags', p.tagNames!.slice(0, 1))}>Merge with another tag…</button>
			<button class="rounded-xl px-4 py-2 text-body-sm text-neutral-500" onclick={() => { cp.dismiss([p.key]); cp.focus = null; }}>Leave it</button>
		</div>
	</div>
{:else if p?.kind === 'locations'}
	<div class="flex flex-col gap-3">
		<div class="flex items-start gap-2">
			<div class="flex-1">
				<div class="text-body font-semibold text-neutral-100">{p.locIds!.length > 1 ? 'Near-duplicate locations' : 'Empty location'}</div>
				<div class="text-caption text-neutral-400">{p.sub}</div>
			</div>
			{#if cp.wide}<button class="text-neutral-500" aria-label="Close" onclick={() => (cp.focus = null)}><X size={18} /></button>{/if}
		</div>
		{#each p.locIds! as id (id)}
			{@const n = cp.items.filter((i) => i.loc === id).length}
			{@const subs = cp.locs.filter((l) => l.parent === id).length}
			<div class="flex items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-900 px-3 py-2">
				<span class="flex-1 text-body-sm text-neutral-100">{cp.path(id)}</span>
				<span class="text-caption text-neutral-500">{n} items{subs ? ` · ${subs} sub` : ''}</span>
				{#if !n && !subs}<button class="p-1 text-neutral-400" aria-label="Delete" onclick={() => cp.deleteLoc(id)}><Trash2 size={15} /></button>{/if}
			</div>
		{/each}
		<div class="flex flex-wrap gap-2">
			{#if p.locIds!.length > 1}
				<button class="flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2 text-body-sm font-medium text-white" onclick={() => cp.startMerge('locs', p.locIds!)}><GitMerge size={16} /> Merge these {p.locIds!.length}</button>
			{:else}
				<button class="flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2 text-body-sm font-medium text-white" onclick={() => { cp.deleteLoc(p.locIds![0]); cp.focus = null; }}><Trash2 size={16} /> Delete</button>
			{/if}
			<button class="rounded-xl px-4 py-2 text-body-sm text-neutral-500" onclick={() => { cp.dismiss([p.key]); cp.focus = null; }}>Leave it</button>
		</div>
	</div>
{:else}
	<div class="flex items-center gap-2 rounded-2xl border border-success-500/30 bg-success-500/10 p-4 text-body-sm text-success-400"><CircleCheck size={16} /> That one's already fixed.</div>
{/if}
