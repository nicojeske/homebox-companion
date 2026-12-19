<script lang="ts">
	/**
	 * PROTOTYPE item page, round 2 ("W", the winning mix): B's status-first page and inline-editable
	 * rows, minus B's big Move button, topped by C's item card (photo, name, location path; no tag
	 * look-alike). The tag is a plain row with Print / Reprint, as in B. A status card only appears
	 * when the item is lent or gone, carrying Returned / Not gone after all as the big button.
	 */
	import { ArrowRightLeft, Handshake, Archive, Printer, Undo2, Pencil, Check, Tag, Trash2, ChevronRight, Plus } from 'lucide-svelte';
	import { qa, ITEM } from './state.svelte';
	import Photo from './Photo.svelte';
	import TagPicker from './TagPicker.svelte';
	const s = $derived(qa.itemState);
	const lent = $derived(s === 'lent' || s === 'overdue');
	let editingRow = $state<string | null>(null);
	let name = $state(ITEM.name);
	let tagList = $state([...ITEM.tags]);
	let vals = $state<Record<string, string>>({
		Description: ITEM.description,
		Quantity: String(ITEM.quantity),
		Manufacturer: ITEM.manufacturer,
		Model: ITEM.model,
		Serial: ITEM.serial,
		Price: ITEM.price,
		'Purchased from': ITEM.purchasedFrom,
		'Product barcode': ITEM.barcode,
	});
	const chip = 'flex items-center gap-1.5 rounded-full border border-neutral-700 px-3.5 py-2 text-body-sm text-neutral-200 hover:bg-neutral-800';
	function done(k: string) {
		editingRow = null;
		qa.toast(`${k} saved`);
	}
</script>

<div class="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
	<!-- C's item card, without the tag -->
	<section>
		<div class="rounded-3xl border border-neutral-700 bg-neutral-900 p-4">
			<div class="flex gap-4">
				<Photo hue={200} cls="h-28 w-28 {s === 'gone' ? 'grayscale opacity-50' : ''}" />
				<div class="min-w-0 flex-1">
					{#if editingRow === 'Name'}
						<div class="flex gap-2">
							<input class="min-w-0 flex-1 rounded-lg border border-primary-500 bg-neutral-800 px-2 py-1.5 text-neutral-100" bind:value={name} />
							<button class="rounded-lg bg-primary-600 px-2 text-white" onclick={() => done('Name')} aria-label="Save"><Check size={16} /></button>
						</div>
					{:else}
						<button class="group text-left text-h4 leading-tight text-neutral-100 {s === 'gone' ? 'line-through decoration-neutral-600' : ''}" onclick={() => (editingRow = 'Name')}>
							{name} <Pencil size={13} class="inline text-neutral-600 group-hover:text-neutral-300" />
						</button>
					{/if}
					<nav class="mt-1 flex flex-wrap items-center gap-0.5 text-caption text-neutral-400">
						{#each ITEM.path as seg, i (seg)}{#if i}<ChevronRight size={12} class="text-neutral-600" />{/if}<a href="#loc" class="hover:text-primary-300">{seg}</a>{/each}
					</nav>
					{#if lent}<div class="mt-2 inline-block rounded-full px-2 py-0.5 text-caption {s === 'overdue' ? 'bg-error-500/20 text-error-400' : 'bg-warning-500/15 text-warning-400'}">Lent to {qa.lend.to || ITEM.lentTo}{s === 'overdue' ? ' · overdue' : ''}</div>{/if}
					{#if s === 'gone'}<div class="mt-2 inline-block rounded-full bg-neutral-700 px-2 py-0.5 text-caption text-neutral-300">Gone · {qa.gone.reason || ITEM.goneReason}</div>{/if}
				</div>
			</div>
			<div class="mt-3 flex gap-2 overflow-x-auto">
				<Photo hue={140} cls="h-16 w-16" /><Photo hue={30} label="serial" cls="h-16 w-16" />
				<button class="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-neutral-700 text-neutral-500" onclick={() => qa.toast(qa.touch ? 'Camera opens' : 'File picker / drop / paste')} aria-label="Add photo"><Plus size={18} /></button>
			</div>
		</div>
	</section>

	<div class="flex flex-col gap-4">
		{#if lent}
			<section class="rounded-3xl border p-5 {s === 'overdue' ? 'border-error-500/50 bg-error-500/10' : 'border-warning-500/40 bg-warning-500/10'}">
				<div class="text-caption uppercase tracking-widest {s === 'overdue' ? 'text-error-400' : 'text-warning-400'}">{s === 'overdue' ? 'Overdue · 18 days' : 'Lent out'}</div>
				<div class="mt-1 text-h3 text-neutral-100">With {qa.lend.to || ITEM.lentTo}</div>
				<div class="text-body-sm text-neutral-400">since {ITEM.lentSince} · due back {ITEM.dueBack}</div>
				<button class="mt-4 w-full rounded-2xl bg-neutral-100 py-3.5 text-body-lg font-semibold text-neutral-900" onclick={() => qa.returned()}>Returned</button>
			</section>
		{:else if s === 'gone'}
			<section class="rounded-3xl border border-neutral-700 bg-neutral-800/70 p-5">
				<div class="text-caption uppercase tracking-widest text-neutral-400">Gone</div>
				<div class="mt-1 text-h3 text-neutral-200">{qa.gone.reason || ITEM.goneReason}, {ITEM.goneDate}</div>
				<div class="text-body-sm text-neutral-500">last in {ITEM.path.join(' › ')}</div>
				<button class="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-neutral-500 py-3.5 text-body-lg text-neutral-100" onclick={() => qa.notGone()}><Undo2 size={18} /> Not gone after all</button>
			</section>
		{/if}

		<div class="flex flex-wrap gap-2">
			<button class={chip} onclick={() => qa.toast(qa.touch ? 'Opens the move task with this item' : 'Opens the location picker')}><ArrowRightLeft size={15} /> Move</button>
			<button class={chip} onclick={() => (qa.lendOpen = true)}><Handshake size={15} /> {lent ? 'Lend to someone else' : 'Lend…'}</button>
			{#if s !== 'gone'}<button class={chip} onclick={() => (qa.goneOpen = true)}><Archive size={15} /> Gone…</button>{/if}
		</div>

		<section class="flex items-center gap-3 rounded-2xl border border-neutral-800 px-4 py-3">
			<Tag size={16} class="text-neutral-500" />
			{#if qa.itemTagged}
				<span class="flex-1 font-mono text-h4 text-neutral-200">{qa.itemAssetId}</span>
			{:else}
				<span class="flex-1 text-body-sm text-warning-400">Not tagged{#if qa.touch}<span class="text-neutral-500"> · or scan a spare tag</span>{/if}</span>
			{/if}
			<button class="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-body-sm text-neutral-200" onclick={() => qa.itemPrint()}><Printer size={15} /> {qa.itemTagged ? 'Reprint' : 'Print tag'}</button>
		</section>

		<section class="divide-y divide-neutral-800 rounded-2xl border border-neutral-800">
			<div class="px-4 py-2.5">
				{#if editingRow === 'Tags'}
					<span class="text-xxs uppercase tracking-wide text-neutral-500">Tags</span>
					<TagPicker tags={tagList} onchange={(t) => (tagList = t)} />
					<button class="mt-2 rounded-lg bg-primary-600 px-3 py-1.5 text-body-sm text-white" onclick={() => done('Tags')}>Done</button>
				{:else}
					<button class="group flex w-full items-start gap-3 text-left" onclick={() => (editingRow = 'Tags')}>
						<span class="w-28 shrink-0 pt-1 text-caption text-neutral-500">Tags</span>
						<span class="flex flex-1 flex-wrap gap-1">{#each tagList as t (t)}<span class="rounded-full bg-neutral-800 px-2.5 py-0.5 text-body-sm text-neutral-200">{t}</span>{/each}</span>
						<Pencil size={14} class="mt-1 text-neutral-600 group-hover:text-neutral-300" />
					</button>
				{/if}
			</div>
			{#each Object.keys(vals) as k (k)}
				<div class="px-4 py-2.5">
					{#if editingRow === k}
						<label class="text-xxs uppercase tracking-wide text-neutral-500" for="iw-{k}">{k}</label>
						<div class="flex gap-2">
							<input id="iw-{k}" class="flex-1 rounded-lg border border-primary-500 bg-neutral-800 px-3 py-2 text-neutral-100" bind:value={vals[k]} />
							<button class="rounded-lg bg-primary-600 px-3 text-white" onclick={() => done(k)} aria-label="Save"><Check size={16} /></button>
						</div>
					{:else}
						<button class="group flex w-full items-start gap-3 text-left" onclick={() => (editingRow = k)}>
							<span class="w-28 shrink-0 pt-0.5 text-caption text-neutral-500">{k}</span>
							<span class="flex-1 text-body-sm text-neutral-200 {k === 'Serial' || k === 'Product barcode' ? 'font-mono' : ''}">{vals[k]}</span>
							<Pencil size={14} class="mt-1 text-neutral-600 group-hover:text-neutral-300" />
						</button>
					{/if}
				</div>
			{/each}
		</section>
		<button class="flex items-center gap-2 self-start text-body-sm text-error-400" onclick={() => qa.toast('Delete sheet: "Mark gone instead" is the prominent button.')}><Trash2 size={15} /> Delete item</button>
	</div>
</div>
