<script lang="ts">
	/**
	 * PROTOTYPE item page variant B, "Status first". The top card answers "where is it right now?"
	 * (home location path / with Jonas, overdue / gone, sold) in the state's colour, carrying that
	 * state's one primary action (Move / Returned / Not gone after all) and the others as secondary.
	 * Below, every detail is an inline-editable row: tap it, change it, done. No edit screen.
	 */
	import { ArrowRightLeft, Handshake, Archive, Printer, Undo2, MapPin, Pencil, Check, Tag, Trash2 } from 'lucide-svelte';
	import { qa, ITEM } from './state.svelte';
	import Photo from './Photo.svelte';
	const s = $derived(qa.itemState);
	const lent = $derived(s === 'lent' || s === 'overdue');
	let editingRow = $state<string | null>(null);
	let vals = $state<Record<string, string>>({
		Name: ITEM.name,
		Description: ITEM.description,
		Quantity: String(ITEM.quantity),
		Tags: ITEM.tags.join(', '),
		Manufacturer: ITEM.manufacturer,
		Model: ITEM.model,
		Serial: ITEM.serial,
		Price: ITEM.price,
		'Purchased from': ITEM.purchasedFrom,
		'Product barcode': ITEM.barcode,
	});
	const card = $derived(
		s === 'overdue' ? 'border-error-500/50 bg-error-500/10' : s === 'lent' ? 'border-warning-500/40 bg-warning-500/10' : s === 'gone' ? 'border-neutral-700 bg-neutral-800/70' : 'border-primary-500/30 bg-primary-500/10',
	);
	const sec = 'flex items-center gap-1.5 rounded-full border border-neutral-700 px-3 py-1.5 text-body-sm text-neutral-200 hover:bg-neutral-800';
</script>

<div class="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
	<div class="order-2 lg:order-1">
		<div class="flex snap-x gap-2 overflow-x-auto lg:flex-col">
			<Photo hue={200} cls="aspect-square w-4/5 shrink-0 snap-start lg:w-full {s === 'gone' ? 'grayscale opacity-50' : ''}" />
			<div class="flex gap-2"><Photo hue={140} cls="h-20 w-20" /><Photo hue={30} label="serial" cls="h-20 w-20" /><button class="h-20 w-20 rounded-xl border-2 border-dashed border-neutral-700 text-caption text-neutral-500" onclick={() => qa.toast('Adds a photo')}>+ photo</button></div>
		</div>
	</div>

	<div class="order-1 flex flex-col gap-4 lg:order-2">
		<section class="rounded-3xl border p-5 {card}">
			{#if lent}
				<div class="text-caption uppercase tracking-widest {s === 'overdue' ? 'text-error-400' : 'text-warning-400'}">{s === 'overdue' ? 'Overdue · 18 days' : 'Lent out'}</div>
				<div class="mt-1 text-h2 text-neutral-100">With {qa.lend.to || ITEM.lentTo}</div>
				<div class="text-body-sm text-neutral-400">since {ITEM.lentSince} · due {ITEM.dueBack} · lives in {ITEM.path.join(' › ')}</div>
				<button class="mt-4 w-full rounded-2xl bg-neutral-100 py-3.5 text-body-lg font-semibold text-neutral-900" onclick={() => qa.returned()}>Returned</button>
				<div class="mt-3 flex flex-wrap gap-2">
					<button class={sec} onclick={() => (qa.lendOpen = true)}><Handshake size={15} /> Lend to someone else</button>
					<button class={sec} onclick={() => (qa.goneOpen = true)}><Archive size={15} /> Gone…</button>
				</div>
			{:else if s === 'gone'}
				<div class="text-caption uppercase tracking-widest text-neutral-400">Gone</div>
				<div class="mt-1 text-h2 text-neutral-200">{qa.gone.reason || ITEM.goneReason}, {ITEM.goneDate}</div>
				<div class="text-body-sm text-neutral-500">last in {ITEM.path.join(' › ')} · tag {qa.itemAssetId} still finds it</div>
				<button class="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-neutral-500 py-3.5 text-body-lg text-neutral-100" onclick={() => qa.notGone()}><Undo2 size={18} /> Not gone after all</button>
			{:else}
				<div class="text-caption uppercase tracking-widest text-primary-300">At home</div>
				<div class="mt-1 flex flex-wrap items-center gap-x-1.5 text-h3 text-neutral-100">
					<MapPin size={20} class="text-primary-300" />
					{#each ITEM.path as seg, i (seg)}{#if i}<span class="text-neutral-600">›</span>{/if}<a href="#loc" class="hover:underline">{seg}</a>{/each}
				</div>
				<button class="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary-600 py-3.5 text-body-lg font-medium text-white" onclick={() => qa.toast(qa.touch ? 'Opens the move task with this item' : 'Opens the location picker')}><ArrowRightLeft size={18} /> Move</button>
				<div class="mt-3 flex flex-wrap gap-2">
					<button class={sec} onclick={() => (qa.lendOpen = true)}><Handshake size={15} /> Lend…</button>
					<button class={sec} onclick={() => (qa.goneOpen = true)}><Archive size={15} /> Gone…</button>
				</div>
			{/if}
		</section>

		<section>
			<div class="flex items-center gap-3">
				{#if qa.itemTagged}
					<span class="flex items-center gap-1.5 font-mono text-h4 text-neutral-200"><Tag size={16} class="text-neutral-500" />{qa.itemAssetId}</span>
				{:else}
					<span class="text-body-sm text-warning-400">Not tagged</span>
				{/if}
				<button class="flex items-center gap-1 text-body-sm text-primary-300" onclick={() => qa.itemPrint()}><Printer size={15} /> {qa.itemTagged ? 'Reprint' : 'Print tag'}</button>
				{#if qa.touch && !qa.itemTagged}<span class="text-caption text-neutral-500">or scan a spare tag now</span>{/if}
			</div>
		</section>

		<section class="divide-y divide-neutral-800 rounded-2xl border border-neutral-800">
			{#each Object.keys(vals) as k (k)}
				<div class="px-4 py-2.5">
					{#if editingRow === k}
						<label class="text-xxs uppercase tracking-wide text-neutral-500" for="ib-{k}">{k}</label>
						<div class="flex gap-2">
							<input id="ib-{k}" class="flex-1 rounded-lg border border-primary-500 bg-neutral-800 px-3 py-2 text-neutral-100" bind:value={vals[k]} />
							<button class="rounded-lg bg-primary-600 px-3 text-white" onclick={() => { editingRow = null; qa.toast(`${k} saved`, () => {}); }} aria-label="Save"><Check size={16} /></button>
						</div>
					{:else}
						<button class="group flex w-full items-start gap-3 text-left" onclick={() => (editingRow = k)}>
							<span class="w-28 shrink-0 pt-0.5 text-caption text-neutral-500">{k}</span>
							<span class="flex-1 {k === 'Name' ? 'text-h4 text-neutral-100' : 'text-body-sm text-neutral-200'} {k === 'Serial' || k === 'Product barcode' ? 'font-mono' : ''}">{vals[k]}</span>
							<Pencil size={14} class="mt-1 text-neutral-600 group-hover:text-neutral-300" />
						</button>
					{/if}
				</div>
			{/each}
		</section>
		<button class="flex items-center gap-2 self-start text-body-sm text-error-400" onclick={() => qa.toast('Delete sheet: "Mark gone instead" is the prominent button.')}><Trash2 size={15} /> Delete item</button>
	</div>
</div>
