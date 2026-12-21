<script lang="ts">
	/**
	 * The header BLE pill (touch devices only, where the browser has Web Bluetooth): the one place
	 * the scanner connects from, for the whole app. It shows the scanner's state:
	 *
	 * - connected: the Faded Ink glyph with a Scan Green dot (DESIGN.md header);
	 * - connecting / reconnecting: a pulsing glyph (no pulse under reduced motion);
	 * - "Tap to reconnect" in Late Red when the silent reconnect after a reload failed;
	 * - off: the Pencil glyph.
	 *
	 * Off and Tap to reconnect connect on a tap (the picker, filtered to the scanner's names, when
	 * this page holds no scanner); the other states open Settings > Scanner, which has Forget. On
	 * mount it starts the silent reconnect of a remembered scanner (once per page load).
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { Bluetooth, BluetoothConnected, BluetoothOff, BluetoothSearching } from 'lucide-svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { bleScanner, type BleScannerService } from '$lib/services/bleScanner.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';

	interface Props {
		scanner?: BleScannerService;
		/** Overrides the device kind (tests). */
		touch?: boolean;
	}

	let { scanner = bleScanner, touch }: Props = $props();

	const shown = $derived((touch ?? device.isTouch) && scanner.isSupported);
	const status = $derived(scanner.status);

	onMount(() => {
		if (shown) void scanner.restore();
	});

	let lastShownError: string | null = null;
	$effect(() => {
		if (!shown) return;
		if (scanner.error && scanner.error !== lastShownError) {
			lastShownError = scanner.error;
			showToast(scanner.error, 'error');
		}
	});

	const name = $derived(scanner.deviceName ?? 'BLE scanner');
	const label = $derived(
		{
			connected: `${name} connected: scanner settings`,
			connecting: `Connecting to ${name}…`,
			reconnecting: `Reconnecting to ${name}…`,
			lost: `${name}: tap to reconnect`,
			off: 'Connect BLE scanner',
		}[status]
	);

	function tap(): void {
		if (status === 'off' || status === 'lost') {
			void scanner.connect();
		} else {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved via resolveNavHref()
			void goto(`${resolveNavHref('/settings')}#settings-scanner`);
		}
	}
</script>

{#if shown}
	<button
		type="button"
		onclick={tap}
		aria-label={label}
		title={label}
		data-status={status}
		class="flex min-h-touch min-w-touch shrink-0 items-center justify-center gap-xs rounded-round font-interface text-label transition-colors {status ===
		'lost'
			? 'border border-late-red px-sm font-semibold text-late-red'
			: status === 'off'
				? 'text-ink-pencil hover:text-ink-faded'
				: 'text-ink-faded hover:text-ink'} {FOCUS_RING}"
	>
		<span class="relative inline-flex" aria-hidden="true">
			{#if status === 'connected'}
				<BluetoothConnected size={20} />
				<span
					class="absolute -right-1 -top-0.5 size-2 rounded-round bg-ok-green"
					data-testid="ble-connected-dot"
				></span>
			{:else if status === 'connecting' || status === 'reconnecting'}
				<BluetoothSearching size={20} class="motion-safe:animate-pulse" />
			{:else if status === 'lost'}
				<BluetoothOff size={18} />
			{:else}
				<Bluetooth size={20} />
			{/if}
		</span>
		{#if status === 'lost'}
			<span aria-hidden="true">Tap to reconnect</span>
		{/if}
	</button>
{/if}
