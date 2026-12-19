<script lang="ts">
	/**
	 * PROTOTYPE item page variant C, "ID card + action list". A compact identity card mirrors the
	 * printed tag (Data Matrix stand-in, the number in two monospace lines with the bottom one
	 * underlined) next to photo, name and full path. Below it, actions are a list of large rows that
	 * reorders by state (Returned first when lent, Not gone after all first when gone), each with a
	 * line saying what it does. Details sit in sections that each open an edit sheet.
	 */
	import { ArrowRightLeft, Handshake, Archive, Printer, Undo2, Pencil, Trash2, ChevronRight, X } from 'lucide-svelte';
	import { qa, ITEM } from './state.svelte';
	import Photo from './Photo.svelte';
	const s = $derived(qa.itemState);
	const lent = $derived(s === 'lent' || s === 'overdue');
	let editSection = $state<string | null>(null);
	const [top, bottom] = $derived(qa.itemAssetId.split('-'));

	type Act = { label: string; sub: string; icon: typeof Printer; run: () => void; primary?: boolean; danger?: boolean };
	const actions: Act[] = $derived([
		...(lent ? [{ label: 'Returned', sub: `Clears the loan to ${ITEM.lentTo}`, icon: Undo2, run: () => qa.returned(), primary: true }] : []),
		...(s === 'gone' ? [{ label: 'Not gone after all', sub: 'Un-archives it, clears the reason', icon: Undo2, run: () => qa.notGone(), primary: true }] : []),
		{ label: 'Move', sub: lent ? 'Ends the loan and moves it' : s === 'gone' ? 'Brings it back and moves it' : 'Pick or scan a new location', icon: ArrowRightLeft, run: () => qa.toast('Opens the location picker / move task') },
		{ label: lent ? 'Lend to someone else' : 'Lend…', sub: 'Borrower, since, due back', icon: Handshake, run: () => (qa.lendOpen = true) },
		...(s !== 'gone' ? [{ label: 'Gone…', sub: 'Sold, given away, thrown away, lost', icon: Archive, run: () => (qa.goneOpen = true) }] : []),
		{ label: qa.itemTagged ? 'Reprint tag' : 'Print tag', sub: qa.itemTagged ? `${qa.itemAssetId} again, partner is a spare` : `Takes 001-${qa.nextTag}, written right away`, icon: Printer, run: () => qa.itemPrint() },
	]);
	const sections: { title: string; rows: [string, string][] }[] = [
		{ title: 'About', rows: [['Description', ITEM.description], ['Quantity', '1'], ['Tags', ITEM.tags.join(', ')]] },
		{ title: 'Product', rows: [['Manufacturer', ITEM.manufacturer], ['Model', ITEM.model], ['Serial', ITEM.serial], ['Product barcode', ITEM.barcode]] },
		{ title: 'Purchase', rows: [['Price', ITEM.price], ['Purchased from', ITEM.purchasedFrom]] },
	];
</script>

<div class="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
	<section>
		<div class="rounded-3xl border border-neutral-700 bg-neutral-900 p-4">
			<div class="flex gap-4">
				<Photo hue={200} cls="h-28 w-28 {s === 'gone' ? 'grayscale opacity-50' : ''}" />
				<div class="min-w-0 flex-1">
					<div class="text-h4 leading-tight text-neutral-100">{ITEM.name}</div>
					<div class="mt-1 text-caption text-neutral-400">{ITEM.path.join(' › ')}</div>
					{#if lent}<div class="mt-2 inline-block rounded-full px-2 py-0.5 text-caption {s === 'overdue' ? 'bg-error-500/20 text-error-400' : 'bg-warning-500/15 text-warning-400'}">With {ITEM.lentTo} · due {ITEM.dueBack}{s === 'overdue' ? ' · overdue' : ''}</div>{/if}
					{#if s === 'gone'}<div class="mt-2 inline-block rounded-full bg-neutral-700 px-2 py-0.5 text-caption text-neutral-300">Gone · {qa.gone.reason || ITEM.goneReason} {ITEM.goneDate}</div>{/if}
				</div>
			</div>
			<!-- printed-tag look-alike -->
			<div class="mt-4 flex items-center gap-3 rounded-xl bg-neutral-100 px-3 py-2 text-neutral-900 {qa.itemTagged ? '' : 'opacity-40'}">
				<div class="grid h-10 w-10 grid-cols-6 gap-px">{#each Array(36) as _, i (i)}<span class="aspect-square {(i * 7 + i * i) % 3 ? 'bg-neutral-900' : ''}"></span>{/each}</div>
				{#if qa.itemTagged}
					<div class="font-mono text-h4 leading-none">{top}<br /><span class="underline">{bottom}</span></div>
				{:else}<div class="text-body-sm">Not tagged · 999-231</div>{/if}
			</div>
		</div>
		<div class="mt-3 hidden gap-2 lg:flex"><Photo hue={200} cls="h-20 w-20" /><Photo hue={140} cls="h-20 w-20" /><Photo hue={30} label="serial" cls="h-20 w-20" /></div>
	</section>

	<section class="flex flex-col gap-4">
		<ul class="overflow-hidden rounded-2xl border border-neutral-800">
			{#each actions as a (a.label)}
				<li class="border-b border-neutral-800 last:border-0">
					<button class="flex w-full items-center gap-3 px-4 py-3.5 text-left {a.primary ? 'bg-primary-600/20' : 'hover:bg-neutral-900'}" onclick={a.run}>
						<a.icon size={20} class={a.primary ? 'text-primary-300' : 'text-neutral-400'} />
						<span class="flex-1"><span class="block {a.primary ? 'font-semibold text-primary-200' : 'text-neutral-100'}">{a.label}</span><span class="block text-caption text-neutral-500">{a.sub}</span></span>
						<ChevronRight size={16} class="text-neutral-600" />
					</button>
				</li>
			{/each}
		</ul>

		{#each sections as sec (sec.title)}
			<div class="rounded-2xl border border-neutral-800 p-4">
				<div class="mb-2 flex items-center justify-between"><span class="text-xxs uppercase tracking-widest text-neutral-500">{sec.title}</span><button class="text-neutral-500 hover:text-neutral-200" onclick={() => (editSection = sec.title)} aria-label="Edit {sec.title}"><Pencil size={14} /></button></div>
				{#each sec.rows as [k, v] (k)}
					<div class="flex justify-between gap-4 py-1 text-body-sm"><span class="text-neutral-500">{k}</span><span class="text-right text-neutral-200 {k === 'Serial' || k === 'Product barcode' ? 'font-mono' : ''}">{v}</span></div>
				{/each}
			</div>
		{/each}
		<button class="flex items-center gap-2 self-start text-body-sm text-error-400" onclick={() => qa.toast('Delete sheet: "Mark gone instead" is the prominent button.')}><Trash2 size={15} /> Delete item</button>
	</section>
</div>

{#if editSection}
	{@const sec = sections.find((x) => x.title === editSection)}
	<button class="fixed inset-0 z-[74] bg-black/60" aria-label="Close" onclick={() => (editSection = null)}></button>
	<div class="fixed inset-x-0 bottom-0 z-[75] rounded-t-3xl border-t border-neutral-700 bg-neutral-900 p-5 pb-10 lg:inset-auto lg:left-1/2 lg:top-1/2 lg:w-[30rem] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-3xl lg:border">
		<div class="mb-3 flex items-center justify-between"><span class="text-h4 text-neutral-100">Edit {editSection}</span><button onclick={() => (editSection = null)} class="text-neutral-400" aria-label="Close"><X size={20} /></button></div>
		{#each sec?.rows ?? [] as [k, v] (k)}
			<label class="mb-1 mt-2 block text-caption text-neutral-400" for="ce-{k}">{k}</label>
			<input id="ce-{k}" class="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-neutral-100" value={v} />
		{/each}
		<button class="mt-4 w-full rounded-xl bg-primary-600 py-3 text-white" onclick={() => { editSection = null; qa.toast('Saved'); }}>Save</button>
	</div>
{/if}
