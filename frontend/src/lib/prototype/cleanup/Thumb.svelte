<script lang="ts">
	// PROTOTYPE: a stand-in photo (a coloured tile), or the "no photo" mark.
	import { ImageOff } from 'lucide-svelte';
	import { cp } from './state.svelte';
	let { id, size = 40 }: { id: string; size?: number } = $props();
	const it = $derived(cp.item(id));
</script>

{#if it && it.photos > 0}
	<span class="inline-block shrink-0 rounded-lg" style="width:{size}px;height:{size}px;background:linear-gradient(135deg,hsl({it.hue} 45% 45%),hsl({(it.hue + 40) % 360} 40% 25%))"></span>
{:else}
	<span class="inline-flex shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-700 text-neutral-600" style="width:{size}px;height:{size}px"><ImageOff size={Math.round(size * 0.4)} /></span>
{/if}
