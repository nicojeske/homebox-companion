<script lang="ts">
	// PROTOTYPE: W's inline-editable detail rows (Tags uses the tag picker). Shared by W1–W3.
	import { Pencil, Check } from 'lucide-svelte';
	import { qa, ITEM } from './state.svelte';
	import TagPicker from './TagPicker.svelte';
	let { skip = [] as string[] }: { skip?: string[] } = $props();
	let editingRow = $state<string | null>(null);
	let tagList = $state([...ITEM.tags]);
	let vals = $state<Record<string, string>>({
		Description: ITEM.description, Quantity: String(ITEM.quantity), Manufacturer: ITEM.manufacturer, Model: ITEM.model,
		Serial: ITEM.serial, Price: ITEM.price, 'Purchased from': ITEM.purchasedFrom, 'Product barcode': ITEM.barcode,
	});
	const keys = $derived(Object.keys(vals).filter((k) => !skip.includes(k)));
</script>

<section class="divide-y divide-neutral-800 rounded-2xl border border-neutral-800">
	<div class="px-4 py-2.5">
		{#if editingRow === 'Tags'}
			<TagPicker tags={tagList} onchange={(t) => (tagList = t)} />
			<button class="mt-2 rounded-lg bg-primary-600 px-3 py-1.5 text-body-sm text-white" onclick={() => (editingRow = null)}>Done</button>
		{:else}
			<button class="group flex w-full items-start gap-3 text-left" onclick={() => (editingRow = 'Tags')}>
				<span class="w-28 shrink-0 pt-1 text-caption text-neutral-500">Tags</span>
				<span class="flex flex-1 flex-wrap gap-1">{#each tagList as t (t)}<span class="rounded-full bg-neutral-800 px-2.5 py-0.5 text-body-sm text-neutral-200">{t}</span>{/each}</span>
				<Pencil size={14} class="mt-1 text-neutral-600 group-hover:text-neutral-300" />
			</button>
		{/if}
	</div>
	{#each keys as k (k)}
		<div class="px-4 py-2.5">
			{#if editingRow === k}
				<div class="flex gap-2">
					<input class="flex-1 rounded-lg border border-primary-500 bg-neutral-800 px-3 py-2 text-neutral-100" bind:value={vals[k]} aria-label={k} />
					<button class="rounded-lg bg-primary-600 px-3 text-white" onclick={() => { editingRow = null; qa.toast(`${k} saved`); }} aria-label="Save"><Check size={16} /></button>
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
