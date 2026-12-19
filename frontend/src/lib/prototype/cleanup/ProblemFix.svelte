<script lang="ts">
	/**
	 * PROTOTYPE: the fix for one problem, the same component Cleanup and the item page's
	 * "Needs a look" strip would share (decided: a fix or dismissal on either side clears both).
	 * size 'sm' = a row of small buttons, 'lg' = big buttons with the blurb (variant C, detail pane).
	 */
	import { Printer, Camera, MapPin, Pencil, EyeOff, GitMerge, Copy, Hash, ScanLine, Sparkles, RotateCcw, Upload } from 'lucide-svelte';
	import { cp, KIND, fmtAid, type Problem } from './state.svelte';

	let { p, size = 'sm', showLabel = true }: { p: Problem; size?: 'sm' | 'lg'; showLabel?: boolean } = $props();
	const it = $derived(p.itemIds.length === 1 ? cp.item(p.itemIds[0]) : undefined);
	let renaming = $state(false);
	let draft = $state('');
	let typed = $state('');

	const btn = $derived(
		size === 'lg'
			? 'flex min-h-touch items-center justify-center gap-2 rounded-xl px-4 text-body font-medium'
			: 'flex items-center gap-1.5 rounded-full px-3 py-1 text-caption font-medium',
	);
	const primary = 'bg-primary-600 text-white hover:bg-primary-500';
	const ghost = 'border border-neutral-700 text-neutral-200 hover:bg-neutral-800';
	const quiet = 'text-neutral-500 hover:text-neutral-300';
	const isz = $derived(size === 'lg' ? 18 : 14);
</script>

<div class={size === 'lg' ? 'flex flex-col gap-2' : 'flex flex-wrap items-center gap-1.5'}>
	{#if showLabel && size === 'sm'}
		<span class="mr-1 text-caption font-semibold text-warning-400">{KIND[p.kind].one}{p.why && p.kind === 'vague' ? ` · ${p.why}` : ''}</span>
	{/if}
	{#if cp.isDismissed(p)}
		<span class="text-caption text-neutral-500">Dismissed</span>
		<button class="{btn} {ghost}" onclick={() => cp.undismiss(p.key)}><RotateCcw size={isz} /> Restore</button>
	{:else if p.kind === 'notTagged' && it}
		<button class="{btn} {primary}" onclick={() => cp.print([it.id])}><Printer size={isz} /> Print {fmtAid(cp.nextTag)}</button>
		{#if cp.touch}
			{#if cp.walking}
				<span class="text-caption text-neutral-500"><ScanLine size={12} class="inline" /> or scan a spare tag now</span>
			{:else}
				<button class="{btn} {ghost}" onclick={() => (cp.sheet = { kind: 'spare', id: it.id })}><ScanLine size={isz} /> Scan a spare</button>
			{/if}
		{:else}
			<form class="flex items-center gap-1" onsubmit={(e) => { e.preventDefault(); const n = Number(typed.replace(/\D/g, '')); if (n) cp.tagWithSpare(it.id, n); typed = ''; }}>
				<input bind:value={typed} placeholder="or type a spare's number" class="{size === 'lg' ? 'w-56 py-2 text-body-sm' : 'w-48 py-1 text-caption'} rounded-full border border-neutral-700 bg-neutral-900 px-3 font-mono text-neutral-100 placeholder:font-sans placeholder:text-neutral-600" />
			</form>
		{/if}
	{:else if p.kind === 'noPhoto' && it}
		<button class="{btn} {primary}" onclick={() => (cp.sheet = { kind: 'photo', id: it.id, step: 'shoot' })}>
			{#if cp.touch}<Camera size={isz} /> Take photo{:else}<Upload size={isz} /> Add photo{/if}
		</button>
		{#if !cp.touch && size === 'lg'}<span class="text-caption text-neutral-500">or drop / paste an image here</span>{/if}
	{:else if p.kind === 'catchAll' && it}
		<button class="{btn} {primary}" onclick={() => (cp.sheet = { kind: 'move', ids: [it.id] })}><MapPin size={isz} /> Move…</button>
		{#if cp.walking}<span class="text-caption text-neutral-500"><ScanLine size={12} class="inline" /> or scan a location code</span>{/if}
	{:else if p.kind === 'vague' && it}
		{#if renaming}
			<form class="flex flex-1 items-center gap-1.5" onsubmit={(e) => { e.preventDefault(); cp.rename(it.id, draft); renaming = false; }}>
				<!-- svelte-ignore a11y_autofocus -->
				<input autofocus bind:value={draft} class="min-w-0 flex-1 rounded-lg border border-primary-500 bg-neutral-900 px-3 py-1.5 text-body-sm text-neutral-100" />
				<button class="{btn} {primary}">Save</button>
				<button type="button" class="{btn} {quiet}" onclick={() => (renaming = false)}>Cancel</button>
			</form>
		{:else}
			<button class="{btn} {primary}" onclick={() => { draft = it.name; renaming = true; }}><Pencil size={isz} /> Rename</button>
			<button class="{btn} {ghost}" onclick={() => (cp.sheet = { kind: 'photo', id: it.id, step: it.photos ? 'diff' : 'shoot' })}><Sparkles size={isz} /> {it.photos ? 'Suggest from photos' : 'Fix from a photo'}</button>
		{/if}
	{:else if p.kind === 'duplicate'}
		<button class="{btn} {primary}" onclick={() => (cp.focus = { kind: 'problem', key: p.key })}><Copy size={isz} /> Compare</button>
	{:else if p.kind === 'sharedId'}
		<button class="{btn} {primary}" onclick={() => (cp.focus = { kind: 'problem', key: p.key })}><Hash size={isz} /> Pick who carries it</button>
	{:else if p.kind === 'tags' || p.kind === 'locations'}
		{#if (p.tagNames?.length ?? 0) > 1 || (p.locIds?.length ?? 0) > 1}
			<button class="{btn} {primary}" onclick={() => cp.startMerge(p.kind === 'tags' ? 'tags' : 'locs', p.kind === 'tags' ? p.tagNames! : p.locIds!)}><GitMerge size={isz} /> Merge…</button>
		{:else}
			<button class="{btn} {primary}" onclick={() => (p.kind === 'tags' ? cp.deleteTag(p.tagNames![0]) : cp.deleteLoc(p.locIds![0]))}>Delete</button>
		{/if}
		<button class="{btn} {ghost}" onclick={() => (cp.focus = { kind: 'problem', key: p.key })}>Details</button>
	{/if}
	{#if !cp.isDismissed(p)}
		<button class="{btn} {quiet}" title="{KIND[p.kind].dismiss}: dismiss, it won't come back" onclick={() => cp.dismiss([p.key], `Dismissed: ${KIND[p.kind].dismiss.toLowerCase()}`)}><EyeOff size={isz} />{#if size === 'lg'} {KIND[p.kind].dismiss}{/if}</button>
	{/if}
</div>
