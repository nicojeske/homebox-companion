<script lang="ts">
	/**
	 * PROTOTYPE (branch prototype/onboarding-location, throwaway): onboarding and the location page.
	 * ?variant=A|B|C, ?screen=onboard|location, ?device=touch|mouse.
	 * See $lib/prototype/shelf-location/state.svelte.ts.
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { Layers } from 'lucide-svelte';
	import { ps, type Variant } from '$lib/prototype/shelf-location/state.svelte';
	import Shell from '$lib/prototype/shelf-location/Shell.svelte';
	import Switcher from '$lib/prototype/shelf-location/Switcher.svelte';
	import DraftForm from '$lib/prototype/shelf-location/DraftForm.svelte';
	import LocParts from '$lib/prototype/shelf-location/LocParts.svelte';
	import OnboardA from '$lib/prototype/shelf-location/OnboardA.svelte';
	import OnboardB from '$lib/prototype/shelf-location/OnboardB.svelte';
	import OnboardC from '$lib/prototype/shelf-location/OnboardC.svelte';
	import LocationA from '$lib/prototype/shelf-location/LocationA.svelte';
	import LocationB from '$lib/prototype/shelf-location/LocationB.svelte';
	import LocationC from '$lib/prototype/shelf-location/LocationC.svelte';

	onMount(() => {
		const v = page.url.searchParams.get('variant');
		if (v === 'A' || v === 'B' || v === 'C') ps.variant = v as Variant;
		const d = page.url.searchParams.get('device');
		if (d === 'touch' || d === 'mouse') ps.device = d;
		const s = page.url.searchParams.get('screen');
		if (s === 'location') ps.screen = 'location';
		ps.startOnboarding();
		if (s === 'location') ps.screen = 'location';
	});

	const title = $derived(
		ps.screen === 'location'
			? (ps.loc(ps.locId)?.name ?? 'Location')
			: ps.step === 'done'
				? 'Done'
				: 'Scan a shelf'
	);
	const back = $derived.by(() => {
		if (ps.screen === 'location') {
			const parent = ps.loc(ps.locId)?.parent;
			return parent ? () => ps.openLoc(parent) : undefined;
		}
		if (ps.variant === 'B') return undefined;
		const order = ps.variant === 'C' ? (['location', 'capture', 'review', 'tags'] as const) : (['location', 'capture', 'review'] as const);
		const i = (order as readonly string[]).indexOf(ps.step);
		return i > 0 ? () => (ps.step = order[i - 1]) : undefined;
	});
</script>

<Shell {title} {back} wide={ps.screen === 'location'}>
	{#if ps.screen === 'onboard'}
		{#if !ps.touch}
			<div class="flex flex-col items-center gap-3 py-16 text-center text-neutral-400">
				<Layers size={40} />
				<p class="max-w-sm text-body-sm">Scanning a shelf is touch-only (decided in "What is the desktop browser for…"). On the desktop, add one item at a time, or open the location page.</p>
				<button class="rounded-lg bg-neutral-800 px-4 py-2 text-neutral-100" onclick={() => (ps.device = 'touch')}>Switch to touch</button>
			</div>
		{:else if ps.variant === 'A'}<OnboardA />{:else if ps.variant === 'B'}<OnboardB />{:else}<OnboardC />{/if}
	{:else if ps.variant === 'A'}<LocationA />{:else if ps.variant === 'B'}<LocationB />{:else}<LocationC />{/if}
</Shell>

{#if ps.screen === 'location'}
	{#if ps.detail}
		<div class="fixed inset-0 z-[55] overflow-y-auto bg-neutral-950 p-4 lg:hidden"><LocParts part="detail" /></div>
	{/if}
	<LocParts part="selectbar" />
	<LocParts part="sheets" />
{/if}
<DraftForm />
<Switcher />
