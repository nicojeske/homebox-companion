<script lang="ts">
	// PROTOTYPE: dialogs every variant shares (their content was decided in earlier tickets).
	import { qa } from './state.svelte';
	import { Copy, Tag, X } from 'lucide-svelte';
	const sheet = 'fixed inset-x-0 bottom-0 z-[75] max-h-[85dvh] overflow-y-auto rounded-t-3xl border-t border-neutral-700 bg-neutral-900 p-5 pb-10 lg:inset-auto lg:left-1/2 lg:top-1/2 lg:w-[30rem] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-3xl lg:border';
	const input = 'w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2.5 text-neutral-100';
	const reasons = ['Sold', 'Given away', 'Thrown away', 'Lost'] as const;
</script>

{#if qa.dup || qa.inUse || qa.lendOpen || qa.goneOpen}
	<button class="fixed inset-0 z-[74] bg-black/60" aria-label="Close" onclick={() => { qa.lendOpen = false; qa.goneOpen = false; qa.inUse = null; }}></button>
{/if}

{#if qa.dup}
	<div class={sheet}>
		<div class="mb-1 flex items-center gap-2 text-warning-400"><Copy size={18} /> Likely duplicate</div>
		<p class="text-body-sm text-neutral-400">
			{qa.dup.kind === 'barcode' ? 'This barcode is already stored on' : qa.dup.kind === 'serial' ? 'Same serial as' : 'A very similar name:'}
		</p>
		<div class="my-3 flex items-center gap-3 rounded-xl bg-neutral-800 p-3">
			<div class="h-14 w-14 rounded-lg bg-gradient-to-br from-sky-700 to-neutral-700"></div>
			<div>
				<div class="font-medium text-neutral-100">{qa.dup.item.name}</div>
				<div class="text-caption text-neutral-400">{qa.dup.item.path} · <span class="font-mono">{qa.dup.item.tag}</span></div>
			</div>
		</div>
		<div class="flex gap-2">
			<button class="flex-1 rounded-xl bg-neutral-800 py-3 text-neutral-100" onclick={() => qa.thisIsIt()}>This is it</button>
			<button class="flex-1 rounded-xl bg-primary-600 py-3 font-medium text-white" onclick={() => qa.anotherOne()}>It's another one</button>
		</div>
		<p class="mt-2 text-caption text-neutral-500">"This is it" discards the draft (after a confirm) and opens the existing item.</p>
	</div>
{/if}

{#if qa.inUse}
	<div class={sheet}>
		<div class="mb-1 flex items-center gap-2 text-error-400"><Tag size={18} /> <span class="font-mono">{qa.inUse.tag}</span> is already in use</div>
		<p class="text-body-sm text-neutral-400">It's the asset ID of <b class="text-neutral-200">{qa.inUse.holder}</b> ({qa.inUse.path}).</p>
		<div class="mt-4 flex gap-2">
			<button class="flex-1 rounded-xl bg-neutral-800 py-3 text-neutral-100" onclick={() => (qa.inUse = null)}>Open that item</button>
			<button class="flex-1 rounded-xl bg-primary-600 py-3 font-medium text-white" onclick={() => qa.moveTagHere()}>Move tag here</button>
		</div>
		<p class="mt-2 text-caption text-neutral-500">Moving clears it from "{qa.inUse.holder}", which then counts as not tagged.</p>
	</div>
{/if}

{#if qa.lendOpen}
	<div class={sheet}>
		<div class="mb-3 flex items-center justify-between"><span class="text-h4 text-neutral-100">Lend</span><button onclick={() => (qa.lendOpen = false)} class="text-neutral-400" aria-label="Close"><X size={20} /></button></div>
		<label class="mb-1 block text-caption text-neutral-400" for="lto">Lent to</label>
		<input id="lto" class={input} bind:value={qa.lend.to} placeholder="Who has it?" />
		<div class="mt-2 flex flex-wrap gap-1.5">
			{#each qa.borrowers as b (b)}
				<button class="rounded-full border px-3 py-1 text-caption {qa.lend.to === b ? 'border-primary-500 bg-primary-500/15 text-primary-300' : 'border-neutral-700 text-neutral-300'}" onclick={() => (qa.lend.to = b)}>{b}</button>
			{/each}
		</div>
		<div class="mt-3 grid grid-cols-2 gap-2">
			<div><label class="mb-1 block text-caption text-neutral-400" for="lsince">Lent since</label><input id="lsince" type="date" class={input} bind:value={qa.lend.since} /></div>
			<div><label class="mb-1 block text-caption text-neutral-400" for="ldue">Due back (optional)</label><input id="ldue" type="date" class={input} bind:value={qa.lend.due} /></div>
		</div>
		<button class="mt-4 w-full rounded-xl bg-primary-600 py-3 font-medium text-white disabled:opacity-40" disabled={!qa.lend.to} onclick={() => qa.doLend()}>Lend{qa.lend.to ? ` to ${qa.lend.to}` : ''}</button>
	</div>
{/if}

{#if qa.goneOpen}
	<div class={sheet}>
		<div class="mb-3 flex items-center justify-between"><span class="text-h4 text-neutral-100">Gone</span><button onclick={() => (qa.goneOpen = false)} class="text-neutral-400" aria-label="Close"><X size={20} /></button></div>
		<div class="grid grid-cols-2 gap-2">
			{#each reasons as r (r)}
				<button class="rounded-xl border py-3 {qa.gone.reason === r ? 'border-primary-500 bg-primary-500/15 text-primary-300' : 'border-neutral-700 text-neutral-200'}" onclick={() => (qa.gone.reason = r)}>{r}</button>
			{/each}
		</div>
		{#if qa.gone.reason === 'Sold'}
			<div class="mt-3 grid grid-cols-2 gap-2">
				<input class={input} placeholder="Buyer (optional)" bind:value={qa.gone.who} />
				<input class={input} placeholder="Price (optional)" bind:value={qa.gone.price} />
			</div>
		{:else if qa.gone.reason === 'Given away'}
			<input class="{input} mt-3" placeholder="Recipient (optional)" bind:value={qa.gone.who} />
		{/if}
		<div class="mt-3"><label class="mb-1 block text-caption text-neutral-400" for="gdate">Date</label><input id="gdate" type="date" class={input} bind:value={qa.gone.date} /></div>
		<textarea class="{input} mt-3" rows="2" placeholder="Note (optional)" bind:value={qa.gone.note}></textarea>
		{#if qa.itemState === 'lent' || qa.itemState === 'overdue'}<p class="mt-2 text-caption text-warning-400">It's lent to Jonas: the loan ends.</p>{/if}
		<button class="mt-4 w-full rounded-xl bg-error-600 py-3 font-medium text-white disabled:opacity-40" disabled={!qa.gone.reason} onclick={() => qa.doGone()}>Mark gone</button>
	</div>
{/if}

<div class="fixed inset-x-0 bottom-36 z-[78] flex flex-col items-center gap-2 px-4 lg:bottom-16 lg:left-64">
	{#each qa.toasts as t (t.id)}
		<div class="flex max-w-md items-center gap-3 rounded-xl border border-neutral-700 bg-neutral-800 px-4 py-2.5 text-body-sm text-neutral-100 shadow-xl">
			<span class="flex-1">{t.msg}</span>
			{#if t.undo}<button class="font-semibold text-primary-300" onclick={() => { t.undo?.(); qa.toasts = qa.toasts.filter((x) => x.id !== t.id); }}>Undo</button>{/if}
		</div>
	{/each}
</div>
