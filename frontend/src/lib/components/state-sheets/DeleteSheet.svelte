<script lang="ts">
	import { Trash2 } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import Sheet from '$lib/components/Sheet.svelte';

	/**
	 * The Delete sheet (spec #40, Foot): Delete is for mistakes and duplicates, so the sheet leads
	 * with Mark gone instead (the prominent button; `onmarkgone` opens the Gone sheet) and keeps
	 * Delete in red below it. Standalone like the Lend and Gone sheets: `ondelete` deletes and
	 * resolves true when it did (the sheet closes; the caller decides where to go next).
	 * `onmarkgone` omitted (the item is gone already): only Delete is offered.
	 */
	interface Props {
		open: boolean;
		/** The item's name, shown under the title. */
		itemName: string;
		/** Mark gone instead: the sheet closes and the caller opens the Gone sheet. */
		onmarkgone?: () => void;
		/** Delete for good; resolves true when it was deleted. */
		ondelete: () => Promise<boolean>;
		/** The delete is running (button loading). */
		busy?: boolean;
	}

	let { open = $bindable(), itemName, onmarkgone, ondelete, busy = false }: Props = $props();

	function markGone(): void {
		open = false;
		onmarkgone?.();
	}

	async function remove(): Promise<void> {
		if (busy) return;
		if (await ondelete()) open = false;
	}
</script>

<Sheet bind:open title="Delete">
	<div class="space-y-lg">
		<p class="text-label text-ink-faded">{itemName}</p>
		<p class="text-body">
			{onmarkgone
				? 'Delete is for mistakes and duplicates. Did it leave the household?'
				: 'Delete is for mistakes and duplicates.'}
		</p>
		<div class="flex flex-col gap-md">
			{#if onmarkgone}
				<Button full onclick={markGone}>Mark gone instead</Button>
			{/if}
			<Button full variant="danger" loading={busy} onclick={() => void remove()}>
				<Trash2 size={16} />
				Delete
			</Button>
		</div>
	</div>
</Sheet>
