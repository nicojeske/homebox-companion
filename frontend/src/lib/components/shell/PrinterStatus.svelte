<script lang="ts">
	/**
	 * The sidebar foot's printer status line: a green dot and "M110 · next 001-281" (the number the
	 * next print takes) when this browser has a printer paired, "Set up printer" (to Settings >
	 * Printer) when it has none, nothing where the browser cannot print. When the Next tag number is
	 * unset, running low or used up ("none left") the line takes the needs-a-look treatment (dashed
	 * Pencil edge, warning mark), paired or not: it is not a failure, so never Late Red. Reads the
	 * shared `printerSettings` and `printerDevice` state, so a print from any screen, a new Next tag
	 * number, Set up and Forget all show here without a reload.
	 */
	import { onMount } from 'svelte';
	import { Printer, TriangleAlert } from 'lucide-svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { printerDevice, type PrinterDeviceService } from '$lib/workflows/printerDevice.svelte';
	import {
		printerSettings,
		type PrinterSettingsService,
	} from '$lib/workflows/printerSettings.svelte';

	interface Props {
		settings?: PrinterSettingsService;
		device?: PrinterDeviceService;
	}

	let { settings = printerSettings, device = printerDevice }: Props = $props();

	// Nothing else loads the printer settings at app start; the status line needs them.
	onMount(() => {
		if (settings.printingAvailable) void settings.ensureLoaded();
	});

	const state = $derived(settings.state);
	/** Why the line needs a look; null when it does not. */
	const look = $derived.by(() => {
		const kinds = settings.warnings.map((w) => w.kind);
		if (kinds.includes('not-set')) return 'the Next tag number is not set';
		if (kinds.includes('none-left')) return 'no tag numbers are left before 999-000';
		if (kinds.includes('running-low')) return 'fewer than 10,000 tag numbers are left';
		return null;
	});
	/** The number the next print takes (past what Homebox holds), typed. */
	const next = $derived(settings.nextTag);
	/** The words after "M110": " · next " before the typed number, none left, or not set. */
	const nextWords = $derived(
		!state ? '' : next ? ' · next ' : settings.noneLeft ? ' · none left' : ' · next not set'
	);
</script>

{#if settings.printingAvailable}
	<div
		class="mb-sm flex min-h-10 items-center gap-sm rounded-card border px-sidebar-inset font-interface text-label {look
			? 'border-dashed border-ink-pencil'
			: 'border-transparent'}"
		aria-label="Printer"
		aria-describedby={look ? 'printer-status-look' : undefined}
	>
		{#if look}
			<TriangleAlert size={16} class="shrink-0 text-ink-faded" aria-hidden="true" />
			<span id="printer-status-look" class="sr-only">Needs a look: {look}.</span>
		{:else if device.paired}
			<span class="mx-xs size-2 shrink-0 rounded-round bg-ok-green" aria-hidden="true"></span>
		{:else}
			<Printer size={16} class="shrink-0 text-ink-faded" aria-hidden="true" />
		{/if}
		{#if device.paired}
			<span class="min-w-0 flex-1 truncate {look ? 'font-bold text-ink' : 'text-ink-faded'}"
				>M110{nextWords}{#if next}<span class="font-record">{next}</span>{/if}</span
			>
			{#if device.battery}
				<span class="shrink-0 text-ink-faded">{device.battery.percent}%</span>
			{/if}
		{:else}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
			<a
				href="{resolveNavHref('/settings')}#settings-printer"
				class="min-w-0 flex-1 truncate rounded-card font-semibold text-brass-ink hover:underline {FOCUS_RING}"
				>Set up printer</a
			>
		{/if}
	</div>
{/if}
