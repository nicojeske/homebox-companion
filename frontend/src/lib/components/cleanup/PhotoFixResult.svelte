<script lang="ts">
	/**
	 * What the Photo fix found, inside the Needs a look block (spec #45): replacements for filled
	 * fields ("Kabel -> USB-C Kabel 2m · Use"), values for empty ones, "Nothing new found". It
	 * outlives the problem it was started for: a photo added to a No photo item clears that
	 * problem at once and the result still shows. Nothing is saved from here but a Use.
	 */
	import FillPill from '$lib/components/item-page/FillPill.svelte';
	import ReplacePill from '$lib/components/item-page/ReplacePill.svelte';
	import { itemDetailWorkflow as workflow } from '$lib/workflows/item-detail.svelte';
	import type { ItemDetail } from '$lib/types';

	interface Props {
		item: ItemDetail;
	}

	let { item }: Props = $props();

	const LABELS: Record<string, string> = {
		name: 'Name',
		description: 'Description',
		manufacturer: 'Manufacturer',
		modelNumber: 'Model number',
		serialNumber: 'Serial number',
		purchasePrice: 'Purchase price',
		purchaseFrom: 'Purchased from',
		notes: 'Notes',
	};
	const label = (key: string): string => LABELS[key] ?? key;
	const oldValue = (key: string): string =>
		String((item as unknown as Record<string, unknown>)[key] ?? '');
</script>

<div class="flex flex-col items-start gap-xs" aria-label="Photo fix">
	{#if workflow.fillStatus === 'running'}
		<p class="text-label text-ink-faded" role="status">
			Looking at {workflow.fillPhotos}
			{workflow.fillPhotos === 1 ? 'photo' : 'photos'}…
		</p>
	{:else if workflow.fillStatus === 'failed'}
		<p role="alert" class="text-label text-late-red">Could not read the photos. Try again.</p>
	{:else if workflow.fillEmpty}
		<p class="text-label text-ink-faded" role="status">Nothing new found</p>
	{:else}
		{#each Object.entries(workflow.fillReplacements) as [key, value] (key)}
			<ReplacePill
				label={label(key)}
				oldValue={oldValue(key)}
				{value}
				busy={workflow.rowSaving}
				onuse={() => void workflow.useReplacement(key)}
				ondismiss={() => workflow.dismissReplacement(key)}
			/>
		{/each}
		{#each Object.entries(workflow.fillRows) as [key, value] (key)}
			<FillPill
				label={label(key)}
				{value}
				busy={workflow.rowSaving}
				onuse={() => void workflow.useFill(key)}
				ondismiss={() => workflow.dismissFill(key)}
			/>
		{/each}
	{/if}
</div>
