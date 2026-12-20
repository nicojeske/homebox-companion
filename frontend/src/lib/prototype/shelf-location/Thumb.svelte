<script lang="ts">
	// PROTOTYPE: a stand-in photo (a coloured tile), or the "no photo" mark.
	import { ImageOff } from 'lucide-svelte';
	let { hue, size = 40, none = false, cls = '' }: { hue: number; size?: number; none?: boolean; cls?: string } = $props();
</script>

{#if !none}
	<span class="inline-block shrink-0 rounded-lg {cls}" style="width:{size}px;height:{size}px;background:linear-gradient(135deg,hsl({hue} 45% 45%),hsl({(hue + 40) % 360} 40% 25%))"></span>
{:else}
	<span class="inline-flex shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-700 text-neutral-600 {cls}" style="width:{size}px;height:{size}px"><ImageOff size={Math.round(size * 0.4)} /></span>
{/if}
