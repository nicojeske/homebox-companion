<script lang="ts">
	/**
	 * Why a print action is disabled, beside it (the caller shows it only while there is a reason).
	 * Showing it loads the printer settings, so every print spot works on a direct open, and a load
	 * that failed offers Retry. An unset Next tag number links to its field in Settings > Printer.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import sharedMessages from '$lib/utils/sharedMessages.json';

	const notSet = sharedMessages.nextTagNumberNotSet;

	let { class: klass = '' }: { class?: string } = $props();

	onMount(() => void printerSettings.ensureLoaded());
</script>

<div class="flex flex-wrap items-center gap-x-sm {klass}">
	{#if printerSettings.printDisabledReason === notSet}
		<a
			href="{resolve('/settings')}#next-tag-number"
			class="inline-flex min-h-touch items-center rounded-tag text-caption text-brass-ink underline {FOCUS_RING}"
			>{notSet}</a
		>
	{:else}
		<p class="text-caption text-ink-faded">{printerSettings.printDisabledReason}</p>
	{/if}
	{#if !printerSettings.state && printerSettings.loadError}
		<Button variant="text" size="sm" onclick={() => void printerSettings.load()}>Retry</Button>
	{/if}
</div>
