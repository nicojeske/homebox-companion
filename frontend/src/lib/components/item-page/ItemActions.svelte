<script lang="ts">
	import { Archive, ArrowRightLeft, HandHelping } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import { LocationSelector } from '$lib/components/form';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { ItemDetail } from '$lib/types';

	/**
	 * The action chips under the item card (spec #40, Action chips): Move (today's move modal; the
	 * location picker sheet replaces it in a later ticket), Lend… (Edit loan… while the item is
	 * lent) and Gone… (hidden while the item is gone). Lend… and Gone… open the page's sheets.
	 */
	interface Props {
		item: ItemDetail;
		/** Lend… / Edit loan… was pressed: the page opens the Lend sheet. */
		onlend: () => void;
		/** Gone… was pressed: the page opens the Gone sheet. */
		ongone: () => void;
	}

	let { item, onlend, ongone }: Props = $props();

	let showMove = $state(false);
	let moveLocationId = $state('');

	function openMove(): void {
		moveLocationId = item.parent?.isLocation ? item.parent.id : '';
		showMove = true;
	}

	async function confirmMove(): Promise<void> {
		const targetId = moveLocationId || null;
		const targetName = targetId
			? locationStore.flatList.find((f) => f.location.id === targetId)?.location.name
			: undefined;
		showMove = false;
		await itemDetailWorkflow.moveTo(targetId, targetName);
	}
</script>

<div class="flex flex-wrap gap-sm">
	<Chip icon={ArrowRightLeft} onclick={openMove}>Move</Chip>
	<Chip icon={HandHelping} onclick={onlend}
		>{item.state.status === 'lent' ? 'Edit loan…' : 'Lend…'}</Chip
	>
	{#if item.state.status !== 'gone'}
		<Chip icon={Archive} onclick={ongone}>Gone…</Chip>
	{/if}
</div>

<Modal bind:open={showMove} title="Move Item">
	<div class="space-y-lg">
		<LocationSelector bind:value={moveLocationId} idPrefix="move-item" fallbackDisplay="Root" />
		<div class="flex gap-md">
			<Button variant="line" full onclick={() => (showMove = false)}>Cancel</Button>
			<Button variant="primary" full onclick={confirmMove} loading={itemDetailWorkflow.isSaving}>
				Move
			</Button>
		</div>
	</div>
</Modal>
