<script lang="ts">
	/**
	 * PROTOTYPE item page W3, "Fix-it". Built on W, but the page also does this item's share of
	 * Cleanup. A "Needs a look" strip lists the item's own data-quality problems with their fix in
	 * place (Not tagged → print / scan; Likely duplicate → compare / not a duplicate; Dismiss). Filled
	 * fields are rows as in W; empty ones collapse into "+ Serial  + Price" chips instead of empty
	 * rows. "Fill from photos" runs the AI over the item's photos and offers values for empty fields
	 * as the same dashed "AI: … · use" pills quick-add uses (never overwriting what's there).
	 */
	import { ArrowRightLeft, Handshake, Archive, Printer, Tag, Undo2, Copy, Sparkles, Loader2, Plus, Pencil, Check, ScanLine, X } from 'lucide-svelte';
	import { qa, ITEM } from './state.svelte';
	import ItemCard from './ItemCard.svelte';
	import TagPicker from './TagPicker.svelte';
	const s = $derived(qa.itemState);
	const lent = $derived(s === 'lent' || s === 'overdue');
	let dupOpen = $state(true);
	let ai = $state<'idle' | 'running' | 'done'>('idle');
	let editing = $state<string | null>(null);
	let tagList = $state([...ITEM.tags]);
	let vals = $state<Record<string, string>>({
		Description: ITEM.description, Quantity: '1', Manufacturer: ITEM.manufacturer, Model: '', Serial: '', Price: '', 'Purchased from': '', 'Product barcode': ITEM.barcode, Notes: '',
	});
	const proposals: Record<string, string> = { Model: 'DTD153Z', Serial: '0471123Y' };
	let offered = $state<Record<string, string>>({});
	const filled = $derived(Object.keys(vals).filter((k) => vals[k] || editing === k));
	const empty = $derived(Object.keys(vals).filter((k) => !vals[k] && editing !== k));
	const problems = $derived((!qa.itemTagged ? 1 : 0) + (dupOpen ? 1 : 0));
	const chip = 'flex items-center gap-1.5 rounded-full border border-neutral-700 px-3.5 py-2 text-body-sm text-neutral-200 hover:bg-neutral-800';
	function fill() {
		ai = 'running';
		setTimeout(() => {
			ai = 'done';
			offered = Object.fromEntries(Object.entries(proposals).filter(([k]) => !vals[k]));
		}, 1100);
	}
	function use(k: string) {
		vals[k] = offered[k];
		delete offered[k];
		offered = { ...offered };
	}
</script>

<div class="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
	<section class="flex flex-col gap-3">
		<ItemCard>
			{#if lent}<div class="mt-2 inline-block rounded-full px-2 py-0.5 text-caption {s === 'overdue' ? 'bg-error-500/20 text-error-400' : 'bg-warning-500/15 text-warning-400'}">Lent to {qa.lend.to || ITEM.lentTo}{s === 'overdue' ? ' · overdue' : ''}</div>{/if}
			{#if s === 'gone'}<div class="mt-2 inline-block rounded-full bg-neutral-700 px-2 py-0.5 text-caption text-neutral-300">Gone · {qa.gone.reason || ITEM.goneReason}</div>{/if}
		</ItemCard>
		<button class="flex items-center justify-center gap-2 rounded-2xl border border-fuchsia-500/40 bg-fuchsia-500/5 py-3 text-body-sm text-fuchsia-200 disabled:opacity-60" disabled={ai === 'running'} onclick={fill}>
			{#if ai === 'running'}<Loader2 size={16} class="animate-spin" /> Reading 3 photos…{:else}<Sparkles size={16} /> Fill empty fields from photos{/if}
		</button>
		{#if ai === 'done' && !Object.keys(offered).length}<p class="text-center text-caption text-neutral-500">Nothing new found in the photos.</p>{/if}
	</section>

	<div class="flex flex-col gap-4">
		{#if lent}
			<section class="rounded-3xl border p-5 {s === 'overdue' ? 'border-error-500/50 bg-error-500/10' : 'border-warning-500/40 bg-warning-500/10'}">
				<div class="text-h4 text-neutral-100">With {qa.lend.to || ITEM.lentTo} since {ITEM.lentSince}</div>
				<div class="text-body-sm {s === 'overdue' ? 'text-error-400' : 'text-neutral-400'}">due back {ITEM.dueBack}{s === 'overdue' ? ' · 18 days overdue' : ''}</div>
				<button class="mt-3 w-full rounded-2xl bg-neutral-100 py-3 font-semibold text-neutral-900" onclick={() => qa.returned()}>Returned</button>
			</section>
		{:else if s === 'gone'}
			<section class="rounded-3xl border border-neutral-700 bg-neutral-800/70 p-5">
				<div class="text-h4 text-neutral-200">{qa.gone.reason || ITEM.goneReason}, {ITEM.goneDate}</div>
				<button class="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-neutral-500 py-3 text-neutral-100" onclick={() => qa.notGone()}><Undo2 size={16} /> Not gone after all</button>
			</section>
		{/if}

		<div class="flex flex-wrap gap-2">
			<button class={chip} onclick={() => qa.toast('Move')}><ArrowRightLeft size={15} /> Move</button>
			<button class={chip} onclick={() => (qa.lendOpen = true)}><Handshake size={15} /> Lend…</button>
			{#if s !== 'gone'}<button class={chip} onclick={() => (qa.goneOpen = true)}><Archive size={15} /> Gone…</button>{/if}
		</div>

		{#if problems && s !== 'gone'}
			<section class="rounded-2xl border border-warning-500/30 bg-warning-500/5">
				<div class="px-4 pt-3 text-xxs uppercase tracking-widest text-warning-400">Needs a look · {problems}</div>
				{#if !qa.itemTagged}
					<div class="flex flex-wrap items-center gap-2 px-4 py-3">
						<Tag size={16} class="text-warning-400" /><span class="flex-1 text-body-sm text-neutral-200">Not tagged</span>
						<button class="flex items-center gap-1.5 rounded-lg bg-neutral-800 px-3 py-1.5 text-body-sm text-neutral-100" onclick={() => qa.itemPrint()}><Printer size={14} /> Print 001-{qa.nextTag}</button>
						{#if qa.touch}<span class="flex items-center gap-1 text-caption text-neutral-500"><ScanLine size={12} /> or scan a spare</span>{/if}
					</div>
				{/if}
				{#if dupOpen}
					<div class="flex flex-wrap items-center gap-2 border-t border-warning-500/20 px-4 py-3">
						<Copy size={16} class="text-warning-400" /><span class="flex-1 text-body-sm text-neutral-200">Likely duplicate of <b>Makita impact driver (DTD152)</b> · Garage › Shelf 1</span>
						<button class="rounded-lg bg-neutral-800 px-3 py-1.5 text-body-sm text-neutral-100" onclick={() => qa.toast('Opens Cleanup compare: keep one')}>Compare</button>
						<button class="rounded-lg px-2 py-1.5 text-body-sm text-neutral-400" onclick={() => { dupOpen = false; qa.toast('Not a duplicate. Dismissed for this item.', () => (dupOpen = true)); }}>Not a duplicate</button>
					</div>
				{/if}
			</section>
		{/if}

		{#if qa.itemTagged}
			<section class="flex items-center gap-3 rounded-2xl border border-neutral-800 px-4 py-3">
				<Tag size={16} class="text-neutral-500" /><span class="flex-1 font-mono text-h4 text-neutral-200">{qa.itemAssetId}</span>
				<button class="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-body-sm text-neutral-200" onclick={() => qa.itemPrint()}><Printer size={15} /> Reprint</button>
			</section>
		{/if}

		<section class="divide-y divide-neutral-800 rounded-2xl border border-neutral-800">
			<div class="px-4 py-2.5">
				{#if editing === 'Tags'}
					<TagPicker tags={tagList} onchange={(t) => (tagList = t)} />
					<button class="mt-2 rounded-lg bg-primary-600 px-3 py-1.5 text-body-sm text-white" onclick={() => (editing = null)}>Done</button>
				{:else}
					<button class="group flex w-full items-start gap-3 text-left" onclick={() => (editing = 'Tags')}>
						<span class="w-28 shrink-0 pt-1 text-caption text-neutral-500">Tags</span>
						<span class="flex flex-1 flex-wrap gap-1">{#each tagList as t (t)}<span class="rounded-full bg-neutral-800 px-2.5 py-0.5 text-body-sm text-neutral-200">{t}</span>{/each}</span>
						<Pencil size={14} class="mt-1 text-neutral-600 group-hover:text-neutral-300" />
					</button>
				{/if}
			</div>
			{#each filled as k (k)}
				<div class="px-4 py-2.5">
					{#if editing === k}
						<div class="flex gap-2">
							<input class="flex-1 rounded-lg border border-primary-500 bg-neutral-800 px-3 py-2 text-neutral-100" placeholder={k} bind:value={vals[k]} aria-label={k} />
							<button class="rounded-lg bg-primary-600 px-3 text-white" onclick={() => (editing = null)} aria-label="Save"><Check size={16} /></button>
						</div>
					{:else}
						<button class="group flex w-full items-start gap-3 text-left" onclick={() => (editing = k)}>
							<span class="w-28 shrink-0 pt-0.5 text-caption text-neutral-500">{k}</span>
							<span class="flex-1 text-body-sm text-neutral-200 {k === 'Serial' || k === 'Product barcode' ? 'font-mono' : ''}">{vals[k]}</span>
							<Pencil size={14} class="mt-1 text-neutral-600 group-hover:text-neutral-300" />
						</button>
					{/if}
				</div>
			{/each}
			{#if empty.length}
				<div class="flex flex-wrap gap-1.5 px-4 py-3">
					{#each empty as k (k)}
						{#if offered[k]}
							<span class="flex items-center gap-1">
								<button class="rounded-full border border-dashed border-fuchsia-400/60 px-2.5 py-1 text-caption text-fuchsia-200 hover:bg-fuchsia-500/10" onclick={() => use(k)}>{k} · AI: {offered[k]} <span class="text-fuchsia-400">use</span></button>
								<button class="text-neutral-500" onclick={() => { delete offered[k]; offered = { ...offered }; }} aria-label="Dismiss"><X size={12} /></button>
							</span>
						{:else}
							<button class="flex items-center gap-1 rounded-full border border-neutral-700 px-2.5 py-1 text-caption text-neutral-400 hover:text-neutral-200" onclick={() => (editing = k)}><Plus size={12} />{k}</button>
						{/if}
					{/each}
				</div>
			{/if}
		</section>
	</div>
</div>
