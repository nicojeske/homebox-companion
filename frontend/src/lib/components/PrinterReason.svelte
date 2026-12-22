<script lang="ts">
	/**
	 * Why a print action is disabled, beside it (the caller shows it only while there is a reason).
	 * Showing it loads the printer settings, so every print spot works on a direct open, and a load
	 * that failed offers Retry.
	 */
	import { onMount } from 'svelte';
	import Button from '$lib/components/Button.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';

	let { class: klass = '' }: { class?: string } = $props();

	onMount(() => void printerSettings.ensureLoaded());
</script>

<div class="flex flex-wrap items-center gap-x-sm {klass}">
	<p class="text-caption text-ink-faded">{printerSettings.printDisabledReason}</p>
	{#if !printerSettings.state && printerSettings.loadError}
		<Button variant="text" size="sm" onclick={() => void printerSettings.load()}>Retry</Button>
	{/if}
</div>
