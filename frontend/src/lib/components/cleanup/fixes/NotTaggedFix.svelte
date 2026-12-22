<script lang="ts">
	/**
	 * Not tagged: Print 001-xxx (the Next tag number: one tap, the number is written once the row
	 * went out), or a spare. Touch: Scan a spare (the camera reads into the field); mouse: Type a
	 * spare. The field is `AssetIdInput`, so a held number, the automatic zone and 999-000 are
	 * refused with the reason and the in-use block (Open that item / Move tag here). The write is
	 * `tagWithSpare`; the item leaves Not tagged at once.
	 */
	import { onMount } from 'svelte';
	import { Printer, QrCode } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import { AssetIdInput } from '$lib/components/form';
	import { device } from '$lib/stores/device.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { tagWithSpare } from '$lib/services/spareTag';
	import { errorMessage } from '$lib/utils/errorMessage';
	import PrinterReason from '$lib/components/PrinterReason.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { FixProps } from './types';

	let props: FixProps = $props();
	void (() => props);

	let spare = $state(false);
	let draft = $state<string | null>(null);
	let refused = $state(false);
	let saving = $state(false);
	const item = $derived(itemDetailWorkflow.item);

	onMount(() => void printerSettings.ensureLoaded());

	async function tag(assetId: string): Promise<void> {
		if (!item || saving) return;
		saving = true;
		try {
			await tagWithSpare(item.id, assetId);
			spare = false;
		} catch (error) {
			showToast(`Could not tag it: ${errorMessage(error, 'something went wrong')}`, 'error');
		} finally {
			saving = false;
		}
	}
</script>

{#if spare}
	<div class="flex w-full flex-col gap-sm">
		<AssetIdInput
			value={draft}
			onChange={(value) => (draft = value)}
			excludeItemId={item?.id}
			onRefusalChange={(blocked) => (refused = blocked)}
			scanTaskLabel="Tagging"
			scanTaskTarget="field"
			showLabel={false}
			focusOnOpen
			scanOnOpen={device.isTouch}
			onScanned={(assetId) => void tag(assetId)}
		/>
		<div class="flex justify-end gap-sm">
			<Button variant="text" size="sm" onclick={() => (spare = false)} disabled={saving}>
				Cancel
			</Button>
			<Button
				variant="primary"
				size="sm"
				onclick={() => draft && void tag(draft)}
				disabled={refused || !draft}
				loading={saving}
			>
				Tag it
			</Button>
		</div>
	</div>
{:else}
	{#if printerSettings.printingAvailable && printerSettings.nextTag}
		<Button
			variant="line"
			size="sm"
			onclick={() => void itemDetailWorkflow.printTag()}
			disabled={printerSettings.printDisabledReason !== null}
			loading={itemDetailWorkflow.isPrinting}
		>
			<Printer size={16} />
			Print {printerSettings.nextTag}
		</Button>
	{:else if printerSettings.printingAvailable && !printerSettings.state && printerSettings.printDisabledReason}
		<PrinterReason />
	{/if}
	<Button variant="line" size="sm" onclick={() => (spare = true)}>
		{#if device.isTouch}<QrCode size={16} />{/if}
		{device.isTouch ? 'Scan a spare' : 'Type a spare'}
	</Button>
{/if}
