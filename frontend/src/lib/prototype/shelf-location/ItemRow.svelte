<script lang="ts">
	// PROTOTYPE: an item row on the location page (thumb, name, asset ID, lent/gone badges, problems).
	import { Check, Handshake, Archive, Sparkle } from 'lucide-svelte';
	import { ps, fmtAid, isTagged, type Item } from './state.svelte';
	import Thumb from './Thumb.svelte';

	let { i, showPath = false }: { i: Item; showPath?: boolean } = $props();
	const selected = $derived(ps.sel.has(i.id));
	let timer: ReturnType<typeof setTimeout> | undefined;
</script>

<div
	class="flex items-center gap-3 rounded-lg px-2 py-2 {ps.detail === i.id ? 'bg-neutral-800' : 'hover:bg-neutral-900'} {i.state === 'gone' ? 'opacity-55' : ''}"
	role="presentation"
	onpointerdown={() => ps.touch && (timer = setTimeout(() => ps.toggleSel(i.id), 450))}
	onpointerup={() => clearTimeout(timer)}
	onpointerleave={() => clearTimeout(timer)}
>
	{#if ps.selecting || !ps.touch}
		<button class="flex h-5 w-5 shrink-0 items-center justify-center rounded border {selected ? 'border-primary-500 bg-primary-600 text-white' : 'border-neutral-600'} {!ps.selecting && !ps.touch ? 'opacity-40 hover:opacity-100' : ''}" aria-label="Select" onclick={() => ps.toggleSel(i.id)}>{#if selected}<Check size={13} />{/if}</button>
	{/if}
	<button class="flex min-w-0 flex-1 items-center gap-3 text-left" onclick={() => (ps.selecting ? ps.toggleSel(i.id) : (ps.detail = i.id))}>
		<Thumb hue={i.hue} size={44} none={!i.photos} />
		<span class="min-w-0 flex-1">
			<span class="block truncate text-body-sm text-neutral-100">{i.name}</span>
			<span class="flex items-center gap-1.5 truncate text-caption text-neutral-500">
				{#if showPath}<span class="truncate">{ps.chain(i.loc).slice(ps.chain(ps.locId).length).map((l) => l.name).join(' › ') || 'directly here'}</span>{/if}
				{#if i.state === 'lent'}<span class="flex items-center gap-1 rounded-full px-1.5 {i.overdue ? 'bg-error-500/15 text-error-300' : 'bg-warning-500/15 text-warning-300'}"><Handshake size={11} /> {i.lentTo}{i.overdue ? ' · overdue' : ''}</span>{/if}
				{#if i.state === 'gone'}<span class="flex items-center gap-1 rounded-full bg-neutral-800 px-1.5"><Archive size={11} /> {i.goneWhy}</span>{/if}
				{#if i.problems}<span class="flex items-center gap-0.5 text-warning-400"><Sparkle size={11} /> {i.problems}</span>{/if}
			</span>
		</span>
		<span class="font-mono text-caption {isTagged(i.aid) ? 'text-neutral-400' : 'text-neutral-700'}">{isTagged(i.aid) ? fmtAid(i.aid) : 'no tag'}</span>
	</button>
</div>
