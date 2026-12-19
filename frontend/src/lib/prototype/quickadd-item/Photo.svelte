<script lang="ts">
	// PROTOTYPE: a fake photo (coloured tile) standing in for a real image.
	let { hue = 210, label = '', cls = 'h-20 w-20' }: { hue?: number; label?: string; cls?: string } = $props();
</script>

<div class="relative shrink-0 overflow-hidden rounded-xl {cls}" style="background: linear-gradient(135deg, hsl({hue} 45% 35%), hsl({(hue + 40) % 360} 30% 18%))">
	{#if label}<span class="absolute bottom-1 left-1 rounded bg-black/50 px-1 text-xxs text-white/80">{label}</span>{/if}
</div>
