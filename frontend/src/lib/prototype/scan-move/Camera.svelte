<script lang="ts">
	/**
	 * PROTOTYPE: the global one-shot camera behind the Scan button (outside a task). It reads one
	 * code and closes. A = full screen. B = half sheet, the screen you came from stays visible.
	 * C = full screen with a "Recent scans" drawer to get back to an earlier code.
	 */
	import { X, Flashlight, History } from 'lucide-svelte';
	import { ps } from './state.svelte';
	import Ble from './Ble.svelte';
	import Viewfinder from './Viewfinder.svelte';
</script>

{#if ps.cameraOpen}
	{#if ps.variant === 'B'}
		<div class="fixed inset-0 z-[65] bg-black/40" onclick={() => (ps.cameraOpen = false)} role="presentation"></div>
		<div class="fixed bottom-0 left-1/2 z-[66] w-full max-w-md -translate-x-1/2 rounded-t-3xl border-t border-neutral-700 bg-neutral-900 p-3 pb-6">
			<div class="mx-auto mb-2 h-1 w-10 rounded-full bg-neutral-600"></div>
			<div class="mb-2 flex items-center gap-2">
				<span class="flex-1 text-body-sm text-neutral-300">Point at a tag, location code or barcode</span>
				<Ble label />
			</div>
			<Viewfinder h="h-56" />
			<p class="mt-2 text-center text-caption text-neutral-500">Reads one code, then closes. The scanner trigger works too.</p>
		</div>
	{:else}
		<div class="fixed inset-0 z-[65] flex flex-col bg-black">
			<div class="flex items-center gap-2 p-3">
				<Ble label />
				<span class="flex-1"></span>
				<button class="flex min-h-touch min-w-touch items-center justify-center text-neutral-300" aria-label="Torch"><Flashlight size={22} /></button>
				<button class="flex min-h-touch min-w-touch items-center justify-center text-neutral-300" onclick={() => (ps.cameraOpen = false)} aria-label="Close"><X size={24} /></button>
			</div>
			<div class="flex-1 px-4"><Viewfinder h="h-full" /></div>
			{#if ps.variant === 'C'}
				<div class="m-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-3">
					<div class="mb-1 flex items-center gap-1.5 text-caption text-neutral-400"><History size={14} /> Recent scans</div>
					{#each ps.recentScans.slice(0, 3) as r (r.raw)}
						<div class="flex justify-between py-1 text-body-sm"><span class="font-mono text-neutral-200">{r.raw}</span><span class="text-neutral-500">{r.label}</span></div>
					{:else}
						<div class="text-body-sm text-neutral-600">None yet</div>
					{/each}
				</div>
			{:else}
				<p class="p-5 text-center text-caption text-neutral-500">Item, location, spare asset tag or product barcode: it opens what it is.</p>
			{/if}
		</div>
	{/if}
{/if}
