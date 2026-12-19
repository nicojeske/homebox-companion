<script lang="ts">
	/**
	 * PROTOTYPE (branch prototype/scan-move, throwaway): scanning and the move task.
	 * ?variant=A|B|C, ?screen=move starts in the move task. See $lib/prototype/scan-move/state.svelte.ts.
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { ps, type Variant } from '$lib/prototype/scan-move/state.svelte';
	import Shell from '$lib/prototype/scan-move/Shell.svelte';
	import Screens from '$lib/prototype/scan-move/Screens.svelte';
	import Camera from '$lib/prototype/scan-move/Camera.svelte';
	import DestPicker from '$lib/prototype/scan-move/DestPicker.svelte';
	import MoveA from '$lib/prototype/scan-move/MoveA.svelte';
	import MoveB from '$lib/prototype/scan-move/MoveB.svelte';
	import MoveC from '$lib/prototype/scan-move/MoveC.svelte';
	import Switcher from '$lib/prototype/scan-move/Switcher.svelte';

	onMount(() => {
		ps.init();
		const v = page.url.searchParams.get('variant');
		if (v === 'A' || v === 'B' || v === 'C') ps.variant = v as Variant;
		const d = page.url.searchParams.get('device');
		if (d === 'touch' || d === 'mouse') ps.device = d;
		if (page.url.searchParams.get('screen') === 'move') ps.startMove();
	});
</script>

<Shell>
	{#if !ps.touch}
		<p class="rounded-2xl border border-neutral-800 p-4 text-body-sm text-neutral-400">
			Mouse device: no Scan button, no BLE indicator, no move task (decided). Moves go through the
			item page and bulk actions. Switch the device back to <b>touch</b>.
		</p>
	{:else if ps.screen.kind === 'move'}
		{#if ps.variant === 'B'}<MoveB />{:else if ps.variant === 'C'}<MoveC />{:else}<MoveA />{/if}
	{:else}
		{#key ps.stack.length}<Screens s={ps.screen} />{/key}
	{/if}
</Shell>

{#if ps.sheet}
	<div class="fixed inset-0 z-[65] bg-black/50" onclick={() => (ps.sheet = null)} role="presentation"></div>
	<div class="fixed bottom-0 left-1/2 z-[66] max-h-[80dvh] w-full max-w-md -translate-x-1/2 overflow-y-auto rounded-t-3xl border-t border-neutral-700 bg-neutral-950 p-4 pb-8">
		<div class="mx-auto mb-3 h-1 w-10 rounded-full bg-neutral-600"></div>
		<Screens s={ps.sheet} inSheet />
	</div>
{/if}
<Camera />
<DestPicker />
<Switcher />
