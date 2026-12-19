<script lang="ts">
	// PROTOTYPE switcher: ←/→ cycles variants, device toggle forces touch or mouse.
	import { ChevronLeft, ChevronRight, X } from 'lucide-svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { dev } from '$app/environment';
	import { protoNav, VARIANTS, type Variant } from './state.svelte';

	function setVariant(v: Variant | null) {
		protoNav.variant = v;
		const url = new URL(page.url);
		if (v) url.searchParams.set('variant', v);
		else url.searchParams.delete('variant');
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url.pathname + url.search, { replaceState: true, noScroll: true, keepFocus: true });
	}

	function step(d: number) {
		const i = VARIANTS.findIndex((x) => x.key === protoNav.variant);
		setVariant(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length].key);
	}

	function onKey(e: KeyboardEvent) {
		const t = e.target as HTMLElement;
		if (t.closest('input, textarea, [contenteditable]')) return;
		if (e.key === 'ArrowLeft') step(-1);
		if (e.key === 'ArrowRight') step(1);
	}

	const current = $derived(VARIANTS.find((x) => x.key === protoNav.variant));
	const devices = ['auto', 'touch', 'mouse'] as const;
</script>

<svelte:window onkeydown={onKey} />

{#if dev && protoNav.variant}
	<div
		class="fixed bottom-24 left-1/2 z-[80] flex -translate-x-1/2 items-center gap-1 rounded-full border-2 border-fuchsia-400 bg-black px-1 py-1 text-xs text-white shadow-2xl lg:bottom-4"
	>
		<button class="rounded-full p-1.5 hover:bg-white/20" onclick={() => step(-1)} aria-label="Previous variant"
			><ChevronLeft size={16} /></button
		>
		<span class="whitespace-nowrap px-1 font-semibold">{current?.key} · {current?.name}</span>
		<button class="rounded-full p-1.5 hover:bg-white/20" onclick={() => step(1)} aria-label="Next variant"
			><ChevronRight size={16} /></button
		>
		<span class="mx-1 h-4 w-px bg-white/30"></span>
		{#each devices as d (d)}
			<button
				class="rounded-full px-2 py-1 {protoNav.device === d ? 'bg-fuchsia-500' : 'hover:bg-white/20'}"
				onclick={() => (protoNav.device = d)}
				title="Device kind (auto = pointer: coarse → touch)"
				>{d}</button
			>
		{/each}
		<button class="rounded-full p-1.5 hover:bg-white/20" onclick={() => setVariant(null)} aria-label="Leave prototype"
			><X size={14} /></button
		>
	</div>
{/if}
