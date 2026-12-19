<script lang="ts">
	/**
	 * PROTOTYPE item page variant A, "Classic detail": photos (left when wide), name, full location
	 * path as a breadcrumb, a status banner when lent or gone with its one-tap way back, a row of
	 * action buttons, then a details list. Edit opens the quick-add form filled with this item.
	 */
	/* eslint-disable svelte/no-navigation-without-resolve */
	import { ArrowRightLeft, Handshake, Archive, Printer, Pencil, Trash2, ChevronRight, Undo2, AlertTriangle, ScanLine } from 'lucide-svelte';
	import { qa, ITEM } from './state.svelte';
	import Photo from './Photo.svelte';
	const s = $derived(qa.itemState);
	const lent = $derived(s === 'lent' || s === 'overdue');
	const rows: [string, string][] = [
		['Quantity', String(ITEM.quantity)],
		['Tags', ITEM.tags.join(', ')],
		['Manufacturer', ITEM.manufacturer],
		['Model', ITEM.model],
		['Serial', ITEM.serial],
		['Price', ITEM.price],
		['Purchased from', ITEM.purchasedFrom],
		['Product barcode', ITEM.barcode],
		['Added', ITEM.added],
	];
	const btn = 'flex flex-col items-center gap-1 rounded-xl border border-neutral-800 bg-neutral-900 px-2 py-3 text-caption text-neutral-200 hover:bg-neutral-800';
</script>

<div class="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
	<section>
		<Photo hue={200} cls="aspect-square w-full {s === 'gone' ? 'opacity-40 grayscale' : ''}" />
		<div class="mt-2 flex gap-2">
			<Photo hue={140} cls="h-16 w-16" /><Photo hue={30} label="serial" cls="h-16 w-16" />
		</div>
	</section>

	<section>
		<nav class="mb-1 flex flex-wrap items-center gap-1 text-body-sm text-neutral-400">
			{#each ITEM.path as seg, i (seg)}
				{#if i}<ChevronRight size={14} class="text-neutral-600" />{/if}
				<a href="#loc" class="hover:text-primary-300">{seg}</a>
			{/each}
		</nav>
		<h2 class="text-h2 text-neutral-100 {s === 'gone' ? 'line-through decoration-neutral-600' : ''}">{ITEM.name}</h2>
		<div class="mt-2 flex flex-wrap items-center gap-2">
			{#if qa.itemTagged}
				<span class="rounded-md border border-neutral-700 px-2 py-0.5 font-mono text-body-sm text-neutral-200">{qa.itemAssetId}</span>
			{:else}
				<span class="rounded-md border border-dashed border-warning-500/50 px-2 py-0.5 text-caption text-warning-400">Not tagged · 999-231</span>
			{/if}
			{#if lent}<span class="rounded-full px-2.5 py-0.5 text-caption {s === 'overdue' ? 'bg-error-500/20 text-error-400' : 'bg-warning-500/15 text-warning-400'}">Lent to {ITEM.lentTo}{s === 'overdue' ? ' · overdue' : ''}</span>{/if}
			{#if s === 'gone'}<span class="rounded-full bg-neutral-700 px-2.5 py-0.5 text-caption text-neutral-300">Gone · {qa.gone.reason || ITEM.goneReason}</span>{/if}
		</div>

		{#if lent}
			<div class="mt-4 flex items-center gap-3 rounded-2xl border p-4 {s === 'overdue' ? 'border-error-500/40 bg-error-500/10' : 'border-warning-500/30 bg-warning-500/10'}">
				<Handshake size={22} class={s === 'overdue' ? 'text-error-400' : 'text-warning-400'} />
				<div class="flex-1 text-body-sm">
					<div class="text-neutral-100">Lent to <b>{qa.lend.to || ITEM.lentTo}</b> since {ITEM.lentSince}</div>
					<div class={s === 'overdue' ? 'text-error-400' : 'text-neutral-400'}>Due back {ITEM.dueBack}{s === 'overdue' ? ' · 18 days overdue' : ''}</div>
				</div>
				<button class="rounded-xl bg-neutral-100 px-5 py-2.5 font-medium text-neutral-900" onclick={() => qa.returned()}>Returned</button>
			</div>
		{:else if s === 'gone'}
			<div class="mt-4 flex items-center gap-3 rounded-2xl border border-neutral-700 bg-neutral-800/60 p-4">
				<Archive size={22} class="text-neutral-400" />
				<div class="flex-1 text-body-sm text-neutral-300">Gone: {qa.gone.reason || ITEM.goneReason}, {ITEM.goneDate}. Last seen in {ITEM.path.join(' › ')}.</div>
				<button class="flex items-center gap-1.5 rounded-xl border border-neutral-600 px-4 py-2.5 text-neutral-100" onclick={() => qa.notGone()}><Undo2 size={16} /> Not gone after all</button>
			</div>
		{/if}

		<div class="mt-4 grid grid-cols-5 gap-2">
			<button class={btn} onclick={() => qa.toast(qa.touch ? 'Opens the move task with this item' : 'Opens the location picker')}><ArrowRightLeft size={20} />Move</button>
			<button class={btn} onclick={() => (qa.lendOpen = true)}><Handshake size={20} />{lent ? 'Lend to…' : 'Lend…'}</button>
			<button class="{btn} {s === 'gone' ? 'opacity-40' : ''}" disabled={s === 'gone'} onclick={() => (qa.goneOpen = true)}><Archive size={20} />Gone…</button>
			<button class={btn} onclick={() => qa.itemPrint()}><Printer size={20} />{qa.itemTagged ? 'Reprint tag' : 'Print tag'}</button>
			<a class={btn} href="/prototype-qa/add?variant={qa.variant}&from=edit"><Pencil size={20} />Edit</a>
		</div>
		{#if !qa.itemTagged && qa.touch}
			<p class="mt-2 flex items-center gap-1.5 text-caption text-neutral-500"><ScanLine size={14} /> Or Edit and scan a spare asset tag.</p>
		{/if}

		<p class="mt-5 text-body text-neutral-300">{ITEM.description}</p>
		<dl class="mt-4 divide-y divide-neutral-800 rounded-xl border border-neutral-800">
			{#each rows as [k, v] (k)}
				<div class="flex justify-between gap-4 px-4 py-2.5 text-body-sm"><dt class="text-neutral-500">{k}</dt><dd class="text-right text-neutral-200 {k === 'Serial' || k === 'Product barcode' ? 'font-mono' : ''}">{v}</dd></div>
			{/each}
		</dl>
		<button class="mt-6 flex items-center gap-2 text-body-sm text-error-400" onclick={() => qa.toast('Delete sheet: "Mark gone instead" is the prominent button.')}><Trash2 size={16} /> Delete</button>
		{#if s === 'overdue'}<p class="mt-2 flex items-center gap-1 text-caption text-neutral-600"><AlertTriangle size={12} /> overdue = past Due back, no notifications</p>{/if}
	</section>
</div>
