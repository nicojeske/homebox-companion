<script lang="ts">
	// PROTOTYPE: stands in for the global scan surface (camera + BLE). Nothing is decoded.
	import { X, Camera } from 'lucide-svelte';
	import { protoNav } from './state.svelte';
	import BleDot from './BleDot.svelte';
</script>

{#if protoNav.scanOpen}
	<div class="fixed inset-0 z-[70] flex flex-col bg-black/90">
		<div class="flex items-center justify-between p-4">
			<BleDot label />
			<button
				class="flex min-h-touch min-w-touch items-center justify-center text-neutral-300"
				onclick={() => (protoNav.scanOpen = false)}
				aria-label="Close"><X size={24} /></button
			>
		</div>
		<div class="mx-6 flex flex-1 items-center justify-center rounded-3xl border-2 border-dashed border-neutral-600">
			<div class="text-center text-neutral-400">
				<Camera size={40} class="mx-auto mb-3" />
				<p>Camera viewfinder</p>
				<p class="text-caption text-neutral-500">
					…or pull the BLE scanner trigger. Item, location, unused tag or product barcode: the
					global scan rule opens it.
				</p>
			</div>
		</div>
		<p class="p-6 text-center text-caption text-neutral-500">
			Prototype: this sheet is the same in every variant.
		</p>
	</div>
{/if}
