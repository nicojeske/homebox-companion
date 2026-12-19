<script lang="ts">
	// PROTOTYPE: C's item card as chosen in round 2 (photo, name, location path, photo strip, no tag).
	import type { Snippet } from 'svelte';
	import { ChevronRight, Plus, Pencil } from 'lucide-svelte';
	import { qa, ITEM } from './state.svelte';
	import Photo from './Photo.svelte';
	let { children, showPath = true }: { children?: Snippet; showPath?: boolean } = $props();
	const gone = $derived(qa.itemState === 'gone');
</script>

<div class="rounded-3xl border border-neutral-700 bg-neutral-900 p-4">
	<div class="flex gap-4">
		<Photo hue={200} cls="h-28 w-28 {gone ? 'grayscale opacity-50' : ''}" />
		<div class="min-w-0 flex-1">
			<button class="group text-left text-h4 leading-tight text-neutral-100 {gone ? 'line-through decoration-neutral-600' : ''}" onclick={() => qa.toast('Name edits inline')}>
				{ITEM.name} <Pencil size={13} class="inline text-neutral-600 group-hover:text-neutral-300" />
			</button>
			{#if showPath}
				<nav class="mt-1 flex flex-wrap items-center gap-0.5 text-caption text-neutral-400">
					{#each ITEM.path as seg, i (seg)}{#if i}<ChevronRight size={12} class="text-neutral-600" />{/if}<a href="#loc" class="hover:text-primary-300">{seg}</a>{/each}
				</nav>
			{/if}
			{@render children?.()}
		</div>
	</div>
	<div class="mt-3 flex gap-2 overflow-x-auto">
		<Photo hue={140} cls="h-16 w-16" /><Photo hue={30} label="serial" cls="h-16 w-16" />
		<button class="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-neutral-700 text-neutral-500" onclick={() => qa.toast(qa.touch ? 'Camera opens' : 'File picker / drop / paste')} aria-label="Add photo"><Plus size={18} /></button>
	</div>
</div>
