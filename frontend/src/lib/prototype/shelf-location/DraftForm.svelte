<script lang="ts">
	/**
	 * PROTOTYPE: a Review card opens the quick-add form (decided in "What do quick-add and the item
	 * page look like?"): photos, Name, Location, Asset tag, Quantity, Tags, Description, then More.
	 * Shortened stand-in; the real one is the quick-add form itself. Scans while open go to this item.
	 */
	import { X, Printer, ScanLine, Sparkles, ChevronDown, TriangleAlert } from 'lucide-svelte';
	import { ps, fmtAid } from './state.svelte';
	import Thumb from './Thumb.svelte';

	const d = $derived(ps.draft(ps.formOpen));
	const dupItem = $derived(d?.dup ? ps.item(d.dup.itemId) : undefined);
</script>

{#if d}
	<div class="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 lg:items-center" role="presentation" onclick={(e) => e.target === e.currentTarget && (ps.formOpen = null)}>
		<div class="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-neutral-800 bg-neutral-900 p-4 lg:rounded-2xl">
			<div class="mb-3 flex items-center gap-2">
				<h2 class="flex-1 text-h4 text-neutral-100">{d.name || 'Unnamed item'}</h2>
				<button class="flex min-h-touch min-w-touch items-center justify-center text-neutral-400" aria-label="Close" onclick={() => (ps.formOpen = null)}><X size={20} /></button>
			</div>
			{#if ps.touch}
				<div class="mb-3 rounded-lg bg-warning-500/10 px-3 py-1.5 text-caption text-warning-300"><ScanLine size={13} class="mr-1 inline" />Scans go to this item while it's open (tag, location, barcode)</div>
			{/if}
			{#if d.dup && !d.dupOk && dupItem}
				<div class="mb-3 rounded-xl border border-error-500/40 bg-error-500/10 p-3 text-body-sm">
					<div class="mb-2 flex items-center gap-2 text-error-300"><TriangleAlert size={16} /> Likely duplicate of <b>{dupItem.name}</b> ({d.dup.why})</div>
					<div class="flex gap-2">
						<button class="flex-1 rounded-lg bg-neutral-800 py-2 text-neutral-100" onclick={() => ps.resolveDup(d.id, 'have it')}>This is it · leave out</button>
						<button class="flex-1 rounded-lg bg-neutral-800 py-2 text-neutral-100" onclick={() => ps.resolveDup(d.id, 'another')}>It's another one</button>
					</div>
				</div>
			{/if}
			<div class="mb-3 flex gap-2">
				<Thumb hue={d.hue} size={72} />
				<span class="flex h-[72px] w-[72px] items-center justify-center rounded-lg border border-dashed border-neutral-700 text-caption text-neutral-500">+ photo</span>
			</div>
			<label class="mb-3 block">
				<span class="text-caption text-neutral-400">Name</span>
				<input class="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-100" placeholder="What is it?" bind:value={d.name} />
				{#if !d.aiName}<span class="mt-1 block text-caption text-warning-400">The AI couldn't name this one: {d.description}</span>{/if}
			</label>
			<div class="mb-3 grid grid-cols-2 gap-3">
				<div>
					<span class="text-caption text-neutral-400">Location</span>
					<div class="mt-1 truncate rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-body-sm text-neutral-200">{ps.path(ps.draftLoc(d))}</div>
					{#if d.loc}<button class="mt-1 text-caption text-primary-400" onclick={() => (d.loc = null)}>Same as the shelf</button>{/if}
				</div>
				<div>
					<span class="text-caption text-neutral-400">Asset tag</span>
					<div class="mt-1 flex items-center gap-1 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 font-mono text-body-sm text-neutral-200">
						<span class="flex-1">{d.aid ? fmtAid(d.aid) : '—'}</span>
						{#if !d.aid}<button class="text-primary-400" aria-label="Print tag" onclick={() => ps.printTags([d.id])}><Printer size={16} /></button>{/if}
					</div>
				</div>
			</div>
			<div class="mb-3">
				<span class="text-caption text-neutral-400">Tags</span>
				<div class="mt-1 flex flex-wrap gap-1.5">
					{#each d.tags as t (t)}<span class="rounded-full bg-neutral-800 px-2.5 py-1 text-caption text-neutral-200">{t}</span>{/each}
					<span class="rounded-full border border-dashed border-neutral-700 px-2.5 py-1 text-caption text-neutral-500">+ tag</span>
				</div>
			</div>
			<label class="mb-3 block">
				<span class="text-caption text-neutral-400">Description <span class="ml-1 rounded bg-primary-500/15 px-1 text-xxs text-primary-300"><Sparkles size={10} class="inline" /> AI</span></span>
				<textarea class="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-body-sm text-neutral-100" rows="2" bind:value={d.description}></textarea>
			</label>
			<div class="mb-4 flex items-center justify-between rounded-lg bg-neutral-800/60 px-3 py-2 text-body-sm text-neutral-400">More · manufacturer, model, serial{d.barcode ? `, barcode ${d.barcode}` : ''} <ChevronDown size={16} /></div>
			<div class="flex gap-2">
				<button class="rounded-lg border border-neutral-700 px-3 py-2.5 text-body-sm text-neutral-300" onclick={() => { ps.setInclude(d.id, false); ps.formOpen = null; }}>Leave out</button>
				<button class="flex-1 rounded-lg bg-primary-600 py-2.5 font-medium text-white" onclick={() => (ps.formOpen = null)}>Done</button>
			</div>
		</div>
	</div>
{/if}
