<script lang="ts">
	/**
	 * Compact BLE scanner status/connect control for a page header.
	 *
	 * Reads `bleScanner` directly rather than taking props - connection state
	 * is app-wide, so every instance of this chip (Browse, item detail, ...)
	 * reflects the same underlying scanner. Renders nothing when Web
	 * Bluetooth isn't supported (desktop browsers, Firefox, Safari), so it
	 * doesn't clutter headers with a control that can never do anything.
	 *
	 * This intentionally does NOT replace `/scan`'s own BLE status panel -
	 * that one shows an inline Disconnect button, error text, and a camera
	 * fallback row; collapsing all of that into a header-sized chip would
	 * lose functionality. Both read/write the same `bleScanner` singleton, so
	 * connecting from either surface is reflected on the other immediately.
	 */
	import { Bluetooth, BluetoothConnected, BluetoothSearching } from 'lucide-svelte';
	import { device } from '$lib/stores/device.svelte';
	import { bleScanner } from '$lib/services/bleScanner.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { FOCUS_RING } from './partStyles';

	interface Props {
		/**
		 * `header`: the phone shell's header (#52). `page` (default): a page's own header, shown
		 * only on the wide layout, where there is no phone header to carry it.
		 */
		placement?: 'header' | 'page';
	}

	let { placement = 'page' }: Props = $props();

	const shown = $derived(
		device.isTouch && bleScanner.isSupported && (placement === 'header' || device.isWide)
	);

	let lastShownError: string | null = null;

	// Only the visible instance reports errors, so the header and a page chip don't toast twice.
	$effect(() => {
		if (!shown) return;
		if (bleScanner.error && bleScanner.error !== lastShownError) {
			lastShownError = bleScanner.error;
			showToast(bleScanner.error, 'error');
		}
	});

	async function toggle(): Promise<void> {
		if (bleScanner.connected) {
			await bleScanner.disconnect();
		} else {
			await bleScanner.connect();
		}
	}

	const label = $derived(
		bleScanner.connecting
			? 'Connecting to scanner…'
			: bleScanner.connected
				? 'Scanner connected — tap to disconnect'
				: 'Connect BLE scanner'
	);
</script>

{#if shown}
	<!-- Faded Ink glyph; a Scan Green dot says it's connected (DESIGN.md header). -->
	<button
		type="button"
		onclick={toggle}
		disabled={bleScanner.connecting}
		aria-label={label}
		title={label}
		class="relative flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-control transition-colors disabled:cursor-wait {bleScanner.connected
			? 'text-ink-faded hover:text-ink'
			: 'text-ink-pencil hover:text-ink-faded'} {FOCUS_RING}"
	>
		<span class="relative inline-flex">
			{#if bleScanner.connecting}
				<BluetoothSearching size={20} class="motion-safe:animate-pulse" />
			{:else if bleScanner.connected}
				<BluetoothConnected size={20} />
				<span
					class="absolute -right-[3px] -top-[2px] h-[7px] w-[7px] rounded-round bg-ok-green"
					aria-hidden="true"
				></span>
			{:else}
				<Bluetooth size={20} />
			{/if}
		</span>
	</button>
{/if}
