<script lang="ts">
	/**
	 * The sidebar foot's printer status line: "M110 · next 001-281" when this browser has a printer
	 * paired, "Set up printer" (to Settings > Printer) when it has none, nothing where the browser
	 * cannot print. Warning ink when the Next tag number is unset or running low. Reads the shared
	 * `printerSettings` and `printerDevice` state, so a print from any screen, a new Next tag number,
	 * Set up and Forget all show here without a reload.
	 */
	import { onMount } from 'svelte';
	import { Printer } from 'lucide-svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { formatAssetId } from '$lib/utils/assetId';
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
	const warn = $derived(
		settings.warnings.some((w) => w.kind === 'not-set' || w.kind === 'running-low')
	);
	const next = $derived.by(() => {
		if (!state) return null;
		return state.is_set && state.next_tag_number !== null
			? formatAssetId(state.next_tag_number)
			: 'not set';
	});
	const line = $derived(next === null ? 'M110' : `M110 · next ${next}`);
</script>

{#if settings.printingAvailable}
	<div
		class="mb-sm flex min-h-10 items-center gap-sm px-[10px] font-interface text-label"
		aria-label="Printer"
	>
		<Printer size={16} class="shrink-0 text-ink-faded" aria-hidden="true" />
		{#if device.paired}
			<span class="min-w-0 flex-1 truncate {warn ? 'font-bold text-late-red' : 'text-ink-faded'}"
				>{line}</span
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
