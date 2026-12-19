<script lang="ts">
	// PROTOTYPE: the one app-wide BLE status indicator. Tap: connect / disconnect / reconnect.
	import { Bluetooth, BluetoothConnected, BluetoothSearching, BluetoothOff } from 'lucide-svelte';
	import { ps } from './state.svelte';
	let { label = false }: { label?: boolean } = $props();
	const text = $derived(
		{ on: 'BCST-47', connecting: 'Connecting…', reconnecting: 'Reconnecting…', lost: 'Tap to reconnect', off: 'Scanner off' }[ps.ble],
	);
</script>

{#if ps.touch}
	<button
		type="button"
		onclick={() => ps.cycleBle()}
		title="BLE scanner"
		class="flex min-h-touch shrink-0 items-center justify-center gap-1.5 rounded-full border px-2.5 text-caption transition-colors
		{ps.ble === 'on'
			? 'border-success-500/40 bg-success-500/10 text-success-500'
			: ps.ble === 'connecting' || ps.ble === 'reconnecting'
				? 'border-warning-500/40 bg-warning-500/10 text-warning-400'
				: ps.ble === 'lost'
					? 'border-error-500/50 bg-error-500/10 text-error-400'
					: 'border-neutral-700 bg-neutral-800/60 text-neutral-500'}"
	>
		{#if ps.ble === 'on'}<BluetoothConnected size={18} />{:else if ps.ble === 'off'}<Bluetooth size={18} />{:else if ps.ble === 'lost'}<BluetoothOff size={18} />{:else}<BluetoothSearching size={18} class="animate-pulse" />{/if}
		{#if label || ps.ble === 'lost'}<span>{text}</span>{/if}
	</button>
{/if}
