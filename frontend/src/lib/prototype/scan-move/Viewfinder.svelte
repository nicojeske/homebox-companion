<script lang="ts">
	// PROTOTYPE: a fake camera viewfinder. Flashes green/red on each read; shows the last code.
	import { ps } from './state.svelte';
	let { h = 'h-48', children }: { h?: string; children?: import('svelte').Snippet } = $props();
</script>

<div class="relative {h} overflow-hidden rounded-2xl bg-gradient-to-br from-neutral-700 via-neutral-800 to-neutral-900">
	<div class="absolute inset-[18%] rounded-xl border-2 transition-colors {ps.flash === 'ok' ? 'border-success-400 bg-success-500/15' : ps.flash === 'warn' ? 'border-error-400 bg-error-500/15' : 'border-white/50'}"></div>
	<div class="absolute inset-x-[18%] top-1/2 h-px animate-pulse bg-error-400/70"></div>
	{#if ps.lastScan}
		<div class="absolute bottom-2 left-2 rounded-md bg-black/60 px-2 py-0.5 font-mono text-xxs text-neutral-300">last: {ps.lastScan}</div>
	{/if}
	{#if children}{@render children()}{/if}
</div>
