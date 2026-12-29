<script lang="ts">
	import { Trash2 } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { insideLine, insideOf, UNSURE_LINE } from './inside.svelte';

	/**
	 * The Delete sheet (spec #40, Foot): Delete is for mistakes and duplicates, so the sheet leads
	 * with Mark gone instead (the prominent button; `onmarkgone` opens the Gone sheet) and keeps
	 * Delete in red below it. Standalone like the Lend and Gone sheets: `ondelete` deletes and
	 * resolves true when it did (the sheet closes; the caller decides where to go next).
	 * `onmarkgone` omitted (the item is gone already): only Delete is offered. A container item's
	 * question says how many things are inside and will be left without a location (#213 M14).
	 */
	interface Props {
		open: boolean;
		/** The item's name, shown under the title. */
		itemName: string;
		/** The item, to say what is inside it. */
		itemId?: string;
		/** Mark gone instead: the sheet closes and the caller opens the Gone sheet. */
		onmarkgone?: () => void;
		/** Delete for good; resolves true when it was deleted. */
		ondelete: () => Promise<boolean>;
		/** The delete is running (button loading). */
		busy?: boolean;
	}

	let {
		open = $bindable(),
		itemName,
		itemId,
		onmarkgone,
		ondelete,
		busy = false,
	}: Props = $props();

	const inside = insideOf(
		() => open,
		() => (itemId ? [itemId] : [])
	);
	/** Delete waits for the count: the question must say it first. */
	const checking = $derived(open && inside.count === null);

	function markGone(): void {
		open = false;
		onmarkgone?.();
	}

	async function remove(): Promise<void> {
		if (busy || checking) return;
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
		{#if inside.count}
			<p class="text-body text-late-red" role="status">
				{insideLine(inside.count, 'it')} They will be left without a location.
			</p>
		{/if}
		{#if inside.unsure}
			<p class="text-label text-ink-faded" role="status">{UNSURE_LINE}</p>
		{/if}
		<div class="flex flex-col gap-md">
			{#if onmarkgone}
				<Button full onclick={markGone}>Mark gone instead</Button>
			{/if}
			<Button full variant="danger" loading={busy || checking} onclick={() => void remove()}>
				<Trash2 size={16} />
				Delete
			</Button>
		</div>
	</div>
</Sheet>
