<script lang="ts">
	/**
	 * PROTOTYPE item page W1, "Sentence". Built on W, but the location, tag, loan and gone state are
	 * written as one plain sentence beside the photo, and every underlined phrase is the control for
	 * that fact: tap the place to move it, the tag to reprint, the borrower to lend to someone else,
	 * the due date to change it. The one-tap way back (It's back / Not gone after all) sits right
	 * under the sentence. The rest is W: card photos, inline-editable rows.
	 */
	import { Undo2, Printer, ScanLine, X } from 'lucide-svelte';
	import { qa, ITEM } from './state.svelte';
	import Photo from './Photo.svelte';
	import DetailRows from './DetailRows.svelte';
	const s = $derived(qa.itemState);
	const lent = $derived(s === 'lent' || s === 'overdue');
	const who = $derived(qa.lend.to || ITEM.lentTo);
	let tagPop = $state(false);
	const link = 'cursor-pointer rounded px-0.5 underline decoration-2 underline-offset-4 hover:bg-white/5';
</script>

<div class="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
	<section class="rounded-3xl border border-neutral-700 bg-neutral-900 p-5">
		<div class="flex gap-4">
			<Photo hue={200} cls="h-24 w-24 {s === 'gone' ? 'grayscale opacity-50' : ''}" />
			<h2 class="text-h3 leading-tight text-neutral-100">{ITEM.name}</h2>
		</div>

		<p class="relative mt-4 text-body-lg leading-loose text-neutral-300">
			{#if s === 'gone'}
				It's <span class="font-semibold text-neutral-100">gone</span>: <button class="{link} decoration-neutral-500 text-neutral-100" onclick={() => (qa.goneOpen = true)}>{(qa.gone.reason || ITEM.goneReason).toLowerCase()}</button>
				on <button class="{link} decoration-neutral-500 text-neutral-100" onclick={() => (qa.goneOpen = true)}>{ITEM.goneDate}</button>.
				It was last in {ITEM.path.join(' › ')}.
			{:else}
				It lives in
				<button class="{link} decoration-primary-500 text-neutral-100" onclick={() => qa.toast(qa.touch ? 'Move task opens with this item' : 'Location picker opens')}>{ITEM.path.join(' › ')}</button>
				and
				{#if qa.itemTagged}
					carries tag <button class="{link} decoration-primary-500 font-mono text-neutral-100" onclick={() => (tagPop = !tagPop)}>{qa.itemAssetId}</button>.
				{:else}
					<button class="{link} decoration-warning-500 text-warning-400" onclick={() => (tagPop = !tagPop)}>has no tag yet</button>.
				{/if}
				{#if lent}
					But <button class="{link} decoration-warning-500 font-semibold text-warning-300" onclick={() => (qa.lendOpen = true)}>{who}</button> has had it since
					<button class="{link} decoration-warning-500 text-neutral-100" onclick={() => (qa.lendOpen = true)}>{ITEM.lentSince}</button>,
					due back <button class="{link} {s === 'overdue' ? 'decoration-error-500 text-error-400' : 'decoration-warning-500 text-neutral-100'}" onclick={() => (qa.lendOpen = true)}>{ITEM.dueBack}</button>{#if s === 'overdue'}<span class="text-error-400">, 18 days ago</span>{/if}.
				{/if}
			{/if}
		</p>

		{#if tagPop}
			<div class="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-neutral-800 p-2">
				<button class="flex items-center gap-1.5 rounded-lg bg-neutral-700 px-3 py-2 text-body-sm text-neutral-100" onclick={() => { qa.itemPrint(); tagPop = false; }}><Printer size={15} /> {qa.itemTagged ? `Reprint ${qa.itemAssetId}` : `Print 001-${qa.nextTag}`}</button>
				{#if qa.touch && !qa.itemTagged}<span class="flex items-center gap-1 text-caption text-neutral-400"><ScanLine size={13} /> or scan a spare tag now</span>{/if}
				<button class="ml-auto p-1 text-neutral-500" onclick={() => (tagPop = false)} aria-label="Close"><X size={16} /></button>
			</div>
		{/if}

		{#if lent}
			<button class="mt-4 w-full rounded-2xl bg-neutral-100 py-3.5 text-body-lg font-semibold text-neutral-900" onclick={() => qa.returned()}>Returned</button>
		{:else if s === 'gone'}
			<button class="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-neutral-500 py-3.5 text-body-lg text-neutral-100" onclick={() => qa.notGone()}><Undo2 size={18} /> Not gone after all</button>
		{:else}
			<div class="mt-4 flex gap-2 text-body-sm">
				<button class="rounded-full border border-neutral-700 px-3.5 py-2 text-neutral-200" onclick={() => (qa.lendOpen = true)}>Lend it to someone…</button>
				<button class="rounded-full border border-neutral-700 px-3.5 py-2 text-neutral-200" onclick={() => (qa.goneOpen = true)}>It's gone…</button>
			</div>
		{/if}

		<div class="mt-4 flex gap-2"><Photo hue={140} cls="h-14 w-14" /><Photo hue={30} label="serial" cls="h-14 w-14" /></div>
	</section>

	<div class="flex flex-col gap-4">
		<DetailRows />
		<p class="text-caption text-neutral-500">Underlined words are the controls. Try Simulate → State: lent / overdue / gone, and Toggle tagged.</p>
	</div>
</div>
