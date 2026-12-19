<script lang="ts">
	/**
	 * PROTOTYPE tag picker (round 2, asked for "a better tag UI"). Chips you can remove, a type-ahead
	 * over the Tags that already exist in Homebox (recent ones when empty), "Create …" only when
	 * nothing matches, and a "did you mean" guard against near-duplicates (Power tools vs
	 * Power-tools), so messy tags aren't made in the first place. AI-suggested tags appear as dashed
	 * chips to accept with one tap.
	 */
	import { Sparkles, X, Plus, CornerDownLeft } from 'lucide-svelte';
	import { qa } from './state.svelte';
	let {
		tags,
		aiSource = false,
		suggestions = [],
		onchange,
	}: { tags: string[]; aiSource?: boolean; suggestions?: string[]; onchange: (t: string[]) => void } = $props();

	let q = $state('');
	let focused = $state(false);
	let active = $state(0);
	const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
	const matches = $derived(
		(q ? qa.allTags.filter((t) => norm(t).includes(norm(q))) : qa.recentTags).filter((t) => !tags.includes(t)).slice(0, 6),
	);
	const exact = $derived(qa.allTags.find((t) => norm(t) === norm(q)));
	const near = $derived(q.length >= 3 && !exact ? qa.allTags.find((t) => norm(t).startsWith(norm(q).slice(0, 4)) && !tags.includes(t)) : undefined);
	type Opt = { label: string; tag: string; create?: boolean; hint?: string };
	const options: Opt[] = $derived([
		...matches.map((t) => ({ label: t, tag: t, hint: t === near ? 'similar' : undefined })),
		...(q.trim() && !exact ? [{ label: `Create “${q.trim()}”`, tag: q.trim(), create: true }] : []),
	]);

	function add(t: string, create = false) {
		if (create) qa.allTags = [...qa.allTags, t];
		onchange([...tags, t]);
		q = '';
		active = 0;
	}
	function onKey(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') { active = Math.min(active + 1, options.length - 1); e.preventDefault(); }
		if (e.key === 'ArrowUp') { active = Math.max(active - 1, 0); e.preventDefault(); }
		if (e.key === 'Enter' && options[active]) { add(options[active].tag, options[active].create); e.preventDefault(); }
		if (e.key === 'Backspace' && !q && tags.length) onchange(tags.slice(0, -1));
		if (e.key === 'Escape') (e.currentTarget as HTMLInputElement).blur();
	}
</script>

<div class="relative">
	<div class="flex min-h-[2.9rem] flex-wrap items-center gap-1.5 rounded-lg border bg-neutral-800 px-2 py-1.5 {focused ? 'border-primary-500' : 'border-neutral-700'}">
		{#each tags as t (t)}
			<span class="flex items-center gap-1 rounded-full bg-neutral-700 py-1 pl-2.5 pr-1 text-body-sm text-neutral-100">
				{#if aiSource}<Sparkles size={12} class="text-fuchsia-300" />{/if}{t}
				<button class="rounded-full p-0.5 text-neutral-400 hover:bg-neutral-600 hover:text-white" onclick={() => onchange(tags.filter((x) => x !== t))} aria-label="Remove {t}"><X size={13} /></button>
			</span>
		{/each}
		<input
			class="min-w-[7rem] flex-1 bg-transparent px-1 py-1 text-body-sm text-neutral-100 placeholder:text-neutral-500 focus:outline-none"
			placeholder={tags.length ? 'Add tag' : 'Add tags, e.g. Tools'}
			bind:value={q}
			onfocus={() => (focused = true)}
			onblur={() => setTimeout(() => (focused = false), 150)}
			oninput={() => (active = 0)}
			onkeydown={onKey}
		/>
	</div>

	{#if suggestions.length}
		<div class="mt-1.5 flex flex-wrap items-center gap-1.5">
			{#each suggestions as t (t)}
				<button class="flex items-center gap-1 rounded-full border border-dashed border-fuchsia-400/60 px-2.5 py-1 text-caption text-fuchsia-200 hover:bg-fuchsia-500/10" onclick={() => add(t)}><Plus size={12} />{t}</button>
			{/each}
			<span class="flex items-center gap-1 text-xxs uppercase tracking-wide text-fuchsia-300/70"><Sparkles size={11} /> AI suggests</span>
		</div>
	{/if}

	{#if focused && options.length}
		<ul class="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-neutral-700 bg-neutral-900 py-1 shadow-2xl">
			{#if !q}<li class="px-3 pb-1 pt-1.5 text-xxs uppercase tracking-wide text-neutral-500">Recent</li>{/if}
			{#each options as o, i (o.label)}
				<li>
					<button
						class="flex w-full items-center gap-2 px-3 py-2.5 text-left text-body-sm {i === active ? 'bg-primary-500/15 text-primary-200' : 'text-neutral-200'}"
						onmousedown={(e) => { e.preventDefault(); add(o.tag, o.create); }}
						onmouseenter={() => (active = i)}
					>
						{#if o.create}<Plus size={14} class="text-neutral-400" />{/if}
						<span class="flex-1">{o.label}</span>
						{#if o.hint}<span class="rounded bg-warning-500/15 px-1.5 text-xxs text-warning-400">already exists · did you mean this?</span>{/if}
						{#if i === active}<CornerDownLeft size={13} class="text-neutral-500" />{/if}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
