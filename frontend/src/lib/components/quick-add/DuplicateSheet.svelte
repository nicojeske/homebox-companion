<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { DuplicateCandidate, DuplicateReason } from '$lib/api/items';
	import Button from '$lib/components/Button.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import ItemRow from '$lib/components/items/ItemRow.svelte';
	import Sheet from '$lib/components/Sheet.svelte';

	/**
	 * The duplicate sheet (spec #42): "You may already have this". Up to 3 existing items that
	 * look like the draft, each as an item row with its mini stamp and the reason (Same barcode /
	 * Same serial / Similar name), an Open it button and, below them, It's a different item. A
	 * bottom sheet on the phone, a centred dialog from 1024px (it is a `Sheet`). The parent
	 * decides what the choices do: this part only reports them, so the barcode lookup can open
	 * it at once as well. `action` adds buttons before Open it for a candidate (One more of these,
	 * Update this item); they are the only filled ones.
	 */
	interface Props {
		open: boolean;
		candidates: DuplicateCandidate[];
		/** It's a different item: carry on with the save. */
		onanother: () => void;
		/** Open it: the parent confirms, opens the item and drops the draft. */
		onjustopen: (candidate: DuplicateCandidate) => void;
		onclose?: () => void;
		action?: Snippet<[DuplicateCandidate]>;
	}

	let { open = $bindable(), candidates, onanother, onjustopen, onclose, action }: Props = $props();

	const REASON_WORDS: Record<DuplicateReason, string> = {
		barcode: 'Same barcode',
		serial: 'Same serial',
		name: 'Similar name',
	};

	/** The reasons; a barcode match also says a quantity the row's pill (above 1) leaves out. */
	function reasonText(c: DuplicateCandidate): string {
		const words = c.reasons.map((r) => REASON_WORDS[r]);
		if (c.reasons.includes('barcode') && c.state.status !== 'gone' && c.quantity <= 1) {
			words.push(`${c.quantity} pc${c.quantity === 1 ? '' : 's'}`);
		}
		return words.join(' · ');
	}
</script>

<Sheet bind:open title="You may already have this" {onclose}>
	<div class="flex flex-col gap-md">
		{#each candidates as candidate (candidate.id)}
			<div class="flex flex-col gap-sm">
				<DrawerList ariaLabel={candidate.name}>
					<ItemRow item={candidate}>
						{#snippet detail()}
							<span class="block truncate text-label font-semibold text-brass-ink"
								>{reasonText(candidate)}</span
							>
						{/snippet}
					</ItemRow>
				</DrawerList>
				<div class="flex flex-wrap gap-sm">
					{@render action?.(candidate)}
					<Button variant="line" size="sm" onclick={() => onjustopen(candidate)}>Open it</Button>
				</div>
			</div>
		{/each}
		<Button variant="line" onclick={onanother}>It's a different item</Button>
	</div>
</Sheet>
