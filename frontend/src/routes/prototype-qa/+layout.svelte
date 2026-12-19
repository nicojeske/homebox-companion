<script lang="ts">
	// PROTOTYPE (branch prototype/quickadd-item): decided shell + ?variant=A|B|C + Simulate panel.
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { qa, type Variant } from '$lib/prototype/quickadd-item/state.svelte';
	import Shell from '$lib/prototype/quickadd-item/Shell.svelte';
	import Switcher from '$lib/prototype/quickadd-item/Switcher.svelte';
	import Dialogs from '$lib/prototype/quickadd-item/Dialogs.svelte';

	let { children }: { children: Snippet } = $props();
	$effect(() => {
		const v = page.url.searchParams.get('variant');
		if (v === 'W' || v === 'A' || v === 'B' || v === 'C') qa.variant = v as Variant;
		const d = page.url.searchParams.get('device');
		if (d === 'touch' || d === 'mouse') qa.device = d;
	});
	onMount(() => qa.init());
</script>

<Shell>{@render children()}</Shell>
<Dialogs />
<Switcher />
