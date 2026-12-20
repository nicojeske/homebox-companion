<script lang="ts">
	// PROTOTYPE: shared header for the round-4 catalogue variations (styles live in catalogue-base.css).
	import { Bluetooth, ChevronLeft, Plus } from 'lucide-svelte';
	let { title, back = false }: { title: string; back?: boolean } = $props();
</script>

<header class="hdr">
	{#if back}<button class="icon-btn" aria-label="Back"><ChevronLeft size={24} strokeWidth={2} /></button>{/if}
	<h1>{title}</h1>
	<span class="ble" title="BLE scanner connected"><Bluetooth size={18} strokeWidth={2} /><i></i></span>
	{#if !back}<button class="btn-brass sm"><Plus size={16} strokeWidth={2.75} /> Add</button>{/if}
</header>
