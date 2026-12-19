<script lang="ts">
	// PROTOTYPE: fake BLE scanner status. Tap cycles off → connecting → connected.
	import { Bluetooth, BluetoothConnected, BluetoothSearching } from 'lucide-svelte';
	import { protoNav } from './state.svelte';
	let { label = false }: { label?: boolean } = $props();
</script>

{#if protoNav.touch}
	<button
		type="button"
		onclick={() => protoNav.cycleBle()}
		title="BLE scanner (prototype: tap to toggle)"
		class="flex min-h-touch shrink-0 items-center justify-center gap-1.5 rounded-full border px-2.5 text-caption transition-colors
		{protoNav.ble === 'on'
			? 'border-success-500/40 bg-success-500/10 text-success-500'
			: protoNav.ble === 'connecting'
				? 'border-warning-500/40 bg-warning-500/10 text-warning-400'
				: 'border-neutral-700 bg-neutral-800/60 text-neutral-500'}"
	>
		{#if protoNav.ble === 'on'}
			<BluetoothConnected size={18} />
		{:else if protoNav.ble === 'connecting'}
			<BluetoothSearching size={18} />
		{:else}
			<Bluetooth size={18} />
		{/if}
		{#if label}
			<span
				>{protoNav.ble === 'on'
					? 'BCST-47'
					: protoNav.ble === 'connecting'
						? 'Connecting…'
						: 'Scanner off'}</span
			>
		{/if}
	</button>
{/if}
