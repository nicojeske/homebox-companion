<script lang="ts">
	/**
	 * PROTOTYPE: one row in a Cleanup item list. Phone: long-press or "Select" enters select mode, then
	 * taps toggle. Desktop: a checkbox per row, the row itself opens the detail pane.
	 */
	import { Check } from 'lucide-svelte';
	import { cp, KIND, fmtAid, isTagged, type Problem } from './state.svelte';
	import Thumb from './Thumb.svelte';

	let { p, sub, chips = [] }: { p: Problem; sub?: string; chips?: Problem[] } = $props();
	const id = $derived(p.itemIds[0]);
	const it = $derived(cp.item(id));
	const sel = $derived(cp.selected.includes(id));
	const active = $derived((cp.focus?.kind === 'problem' && cp.focus.key === p.key) || (cp.focus?.kind === 'item' && cp.focus.id === id));
	let timer: ReturnType<typeof setTimeout> | undefined;
	let longFired = false;
	function down() {
		if (cp.wide) return;
		longFired = false;
		timer = setTimeout(() => {
			cp.selecting = true;
			if (!sel) cp.toggleSel(id);
			longFired = true;
		}, 450);
	}
	function click() {
		clearTimeout(timer);
		if (longFired) {
			longFired = false;
			return;
		}
		if (cp.selecting && !cp.wide) cp.toggleSel(id);
		else cp.focus = { kind: 'problem', key: p.key };
	}
</script>

{#if it}
	<div class="flex items-center gap-2 rounded-xl px-2 py-1.5 {active ? 'bg-primary-500/15 ring-1 ring-primary-500/50' : sel ? 'bg-primary-500/10' : 'hover:bg-neutral-900'} {cp.isDismissed(p) ? 'opacity-50' : ''}">
		{#if cp.wide || cp.selecting}
			<button class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border {sel ? 'border-primary-500 bg-primary-600 text-white' : 'border-neutral-600'}" aria-label="Select" onclick={() => cp.toggleSel(id)}>
				{#if sel}<Check size={14} />{/if}
			</button>
		{/if}
		<button class="flex min-w-0 flex-1 items-center gap-3 text-left" onpointerdown={down} onclick={click}>
			<Thumb {id} size={40} />
			<span class="min-w-0 flex-1">
				<span class="block truncate text-body-sm text-neutral-100">{it.name}</span>
				<span class="block truncate text-caption text-neutral-500">{sub ?? cp.path(it.loc)}{it.state === 'lent' ? ` · lent to ${it.lentTo}` : ''}</span>
				{#if chips.length}
					<span class="mt-0.5 flex flex-wrap gap-1">
						{#each chips as c (c.key)}<span class="rounded-full bg-warning-500/15 px-1.5 text-xxs text-warning-300">{KIND[c.kind].one}</span>{/each}
					</span>
				{/if}
			</span>
			<span class="font-mono text-xxs {isTagged(it.aid) ? 'text-neutral-400' : 'text-neutral-700'}">{isTagged(it.aid) ? fmtAid(it.aid) : 'no tag'}</span>
		</button>
	</div>
{/if}
