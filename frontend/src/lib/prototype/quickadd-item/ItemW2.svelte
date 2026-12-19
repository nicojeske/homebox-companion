<script lang="ts">
	/**
	 * PROTOTYPE item page W2, "State switch". Built on W, but "where is it?" becomes a three-way
	 * control under the card: At home · Lent out · Gone. The lit segment is the current state; tapping
	 * another segment opens that state's form inline right under it (no sheet), and confirming moves
	 * the switch. Going back to At home is the Returned / Not gone after all action, with one confirm
	 * tap. Each state's panel shows its facts (location + Move, borrower + dates, reason + date).
	 */
	import { House, Handshake, Archive, ArrowRightLeft, Printer, Tag } from 'lucide-svelte';
	import { qa, ITEM } from './state.svelte';
	import ItemCard from './ItemCard.svelte';
	import DetailRows from './DetailRows.svelte';
	type Seg = 'home' | 'lent' | 'gone';
	const cur = $derived<Seg>(qa.itemState === 'overdue' ? 'lent' : qa.itemState);
	let pending = $state<Seg | null>(null);
	const reasons = ['Sold', 'Given away', 'Thrown away', 'Lost'] as const;
	const segs: { k: Seg; label: string; icon: typeof House; on: string }[] = [
		{ k: 'home', label: 'At home', icon: House, on: 'bg-primary-600 text-white' },
		{ k: 'lent', label: 'Lent out', icon: Handshake, on: 'bg-warning-500 text-neutral-900' },
		{ k: 'gone', label: 'Gone', icon: Archive, on: 'bg-neutral-500 text-white' },
	];
	const input = 'w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2.5 text-neutral-100';
	function pick(k: Seg) {
		pending = k === cur ? null : k;
	}
	function confirmHome() {
		if (cur === 'lent') qa.returned();
		else qa.notGone();
		pending = null;
	}
</script>

<div class="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
	<section><ItemCard showPath={false} /></section>

	<div class="flex flex-col gap-4">
		<section class="rounded-3xl border border-neutral-800 bg-neutral-900 p-2">
			<div class="grid grid-cols-3 gap-1 rounded-2xl bg-neutral-950 p-1">
				{#each segs as sg (sg.k)}
					<button
						class="flex flex-col items-center gap-1 rounded-xl py-2.5 text-body-sm transition {cur === sg.k ? sg.on + ' font-semibold' : pending === sg.k ? 'bg-neutral-800 text-neutral-100 ring-1 ring-neutral-500' : 'text-neutral-400 hover:bg-neutral-800'}"
						onclick={() => pick(sg.k)}
					>
						<sg.icon size={18} />{sg.label}
					</button>
				{/each}
			</div>

			<div class="p-3">
				{#if pending === 'lent'}
					<div class="text-caption text-neutral-400">{cur === 'gone' ? 'It comes back and is lent out.' : 'Lend it'}</div>
					<input class="{input} mt-2" placeholder="Who has it?" bind:value={qa.lend.to} />
					<div class="mt-2 flex flex-wrap gap-1.5">{#each qa.borrowers as b (b)}<button class="rounded-full border px-3 py-1 text-caption {qa.lend.to === b ? 'border-warning-500 text-warning-300' : 'border-neutral-700 text-neutral-300'}" onclick={() => (qa.lend.to = b)}>{b}</button>{/each}</div>
					<div class="mt-2 grid grid-cols-2 gap-2"><input type="date" class={input} bind:value={qa.lend.since} aria-label="Lent since" /><input type="date" class={input} bind:value={qa.lend.due} aria-label="Due back" /></div>
					<div class="mt-3 flex gap-2"><button class="flex-1 rounded-xl py-3 text-neutral-400" onclick={() => (pending = null)}>Cancel</button><button class="flex-1 rounded-xl bg-warning-500 py-3 font-semibold text-neutral-900 disabled:opacity-40" disabled={!qa.lend.to} onclick={() => { qa.doLend(); pending = null; }}>Lend{qa.lend.to ? ` to ${qa.lend.to}` : ''}</button></div>
				{:else if pending === 'gone'}
					<div class="text-caption text-neutral-400">{cur === 'lent' ? 'The loan ends.' : 'Why is it gone?'}</div>
					<div class="mt-2 grid grid-cols-2 gap-2">{#each reasons as r (r)}<button class="rounded-xl border py-2.5 text-body-sm {qa.gone.reason === r ? 'border-neutral-300 bg-neutral-700 text-white' : 'border-neutral-700 text-neutral-300'}" onclick={() => (qa.gone.reason = r)}>{r}</button>{/each}</div>
					{#if qa.gone.reason === 'Sold'}<div class="mt-2 grid grid-cols-2 gap-2"><input class={input} placeholder="Buyer" bind:value={qa.gone.who} /><input class={input} placeholder="Price" bind:value={qa.gone.price} /></div>{/if}
					<div class="mt-3 flex gap-2"><button class="flex-1 rounded-xl py-3 text-neutral-400" onclick={() => (pending = null)}>Cancel</button><button class="flex-1 rounded-xl bg-neutral-200 py-3 font-semibold text-neutral-900 disabled:opacity-40" disabled={!qa.gone.reason} onclick={() => { qa.doGone(); pending = null; }}>Mark gone</button></div>
				{:else if pending === 'home'}
					<button class="w-full rounded-2xl bg-neutral-100 py-3.5 text-body-lg font-semibold text-neutral-900" onclick={confirmHome}>{cur === 'lent' ? 'Returned' : 'Not gone after all'}</button>
					<p class="mt-2 text-center text-caption text-neutral-500">Back to {ITEM.path.join(' › ')}</p>
				{:else if cur === 'lent'}
					<div class="flex items-baseline justify-between"><span class="text-h4 text-neutral-100">With {qa.lend.to || ITEM.lentTo}</span>{#if qa.itemState === 'overdue'}<span class="text-caption font-semibold text-error-400">18 days overdue</span>{/if}</div>
					<div class="text-body-sm text-neutral-400">since {ITEM.lentSince} · due back {ITEM.dueBack} · lives in {ITEM.path.join(' › ')}</div>
					<p class="mt-2 text-caption text-neutral-500">Tap At home when it's back.</p>
				{:else if cur === 'gone'}
					<div class="text-h4 text-neutral-200">{qa.gone.reason || ITEM.goneReason}, {ITEM.goneDate}</div>
					<div class="text-body-sm text-neutral-500">last in {ITEM.path.join(' › ')}</div>
				{:else}
					<div class="flex items-center gap-3">
						<span class="flex-1 text-body text-neutral-100">{ITEM.path.join(' › ')}</span>
						<button class="flex items-center gap-1.5 rounded-full border border-neutral-700 px-3 py-1.5 text-body-sm text-neutral-200" onclick={() => qa.toast(qa.touch ? 'Move task opens with this item' : 'Location picker opens')}><ArrowRightLeft size={14} /> Move</button>
					</div>
				{/if}
			</div>
		</section>

		<section class="flex items-center gap-3 rounded-2xl border border-neutral-800 px-4 py-3">
			<Tag size={16} class="text-neutral-500" />
			{#if qa.itemTagged}<span class="flex-1 font-mono text-h4 text-neutral-200">{qa.itemAssetId}</span>{:else}<span class="flex-1 text-body-sm text-warning-400">Not tagged</span>{/if}
			<button class="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-body-sm text-neutral-200" onclick={() => qa.itemPrint()}><Printer size={15} /> {qa.itemTagged ? 'Reprint' : 'Print tag'}</button>
		</section>

		<DetailRows />
	</div>
</div>
