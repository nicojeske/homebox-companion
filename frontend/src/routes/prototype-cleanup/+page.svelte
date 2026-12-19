<script lang="ts">
	/**
	 * PROTOTYPE (branch prototype/cleanup, throwaway): the Cleanup page.
	 * ?variant=A|B|C, ?device=touch|mouse. See $lib/prototype/cleanup/state.svelte.ts.
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { cp, type Variant } from '$lib/prototype/cleanup/state.svelte';
	import Shell from '$lib/prototype/cleanup/Shell.svelte';
	import Sheets from '$lib/prototype/cleanup/Sheets.svelte';
	import Switcher from '$lib/prototype/cleanup/Switcher.svelte';
	import VariantA from '$lib/prototype/cleanup/VariantA.svelte';
	import VariantB from '$lib/prototype/cleanup/VariantB.svelte';
	import VariantC from '$lib/prototype/cleanup/VariantC.svelte';

	onMount(() => {
		cp.init();
		const v = page.url.searchParams.get('variant');
		if (v === 'A' || v === 'B' || v === 'C' || v === 'AC') cp.variant = v as Variant;
		const d = page.url.searchParams.get('device');
		if (d === 'touch' || d === 'mouse') cp.device = d;
	});
</script>

<Shell>
	{#if cp.variant === 'B'}<VariantB />{:else if cp.variant === 'C'}<VariantC />{:else if cp.variant === 'AC' && cp.oneByOne}<VariantC embedded />{:else}<VariantA />{/if}
</Shell>
<Sheets />
<Switcher />
