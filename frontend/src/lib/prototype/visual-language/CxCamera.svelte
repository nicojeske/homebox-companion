<script lang="ts">
	// PROTOTYPE: shared camera scene for the round-4 catalogue variations; the read result is a snippet.
	import type { Snippet } from 'svelte';
	import { Bluetooth, Flashlight, X } from 'lucide-svelte';
	import { ps } from './state.svelte';
	import DataMatrix from './DataMatrix.svelte';
	let { result }: { result: Snippet } = $props();
</script>

<div class="camera">
	<div class="cam-top">
		<span class="ble on"><Bluetooth size={18} strokeWidth={2} /> Scanner on</span>
		<button class="icon-btn" aria-label="Torch"><Flashlight size={22} strokeWidth={2} /></button>
		<button class="icon-btn" aria-label="Close"><X size={24} strokeWidth={2} /></button>
	</div>
	<div class="scene">
		<div class="box-edge"></div>
		<div class="sticker"><DataMatrix code="a1044" size={54} color="#15120e" /><span>001<br /><u>044</u></span></div>
		<div class="finder" class:read={!!ps.scanRead}><i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i></div>
		{#if ps.scanRead}{#key ps.flashKey}{@render result()}{/key}{/if}
	</div>
	{#if !ps.scanRead}
		<p class="cam-hint" class:fail={ps.flash === 'fail'}>
			{ps.flash === 'fail' ? "Couldn't read that. Hold steady, a hand's width away." : 'Point at an asset tag, location code or product barcode'}
		</p>
	{/if}
</div>
