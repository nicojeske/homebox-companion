<script lang="ts">
	/**
	 * In a catch-all: Move… The location picker without the catch-all locations (and what is in
	 * them), search and + New location included, with "Or scan a location tag" on touch. The move
	 * goes through the item state service, so a lent or gone item follows the destination-wins rule.
	 */
	import Button from '$lib/components/Button.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { FixProps } from './types';

	let { look }: FixProps = $props();
	let open = $state(false);
	const item = $derived(itemDetailWorkflow.item);
</script>

<Button variant="line" size="sm" onclick={() => (open = true)}>Move…</Button>
{#if item}
	<LocationPickerSheet
		bind:open
		itemName={item.name}
		currentId={look.catchAll?.id ?? null}
		herePickable
		excludeCatchAll
		busy={itemDetailWorkflow.stateChanging}
		onpick={(locationId) => itemDetailWorkflow.move(locationId)}
	/>
{/if}
