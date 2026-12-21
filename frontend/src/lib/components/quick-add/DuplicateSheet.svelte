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
	 * Same serial / Similar name), a Just open button and, below them, It's another one. A
	 * bottom sheet on the phone, a centred dialog from 1024px (it is a `Sheet`). The parent
	 * decides what the choices do: this part only reports them, so the barcode lookup can open
	 * it at once as well. `action` adds buttons beside Just open for a candidate (This is it).
	 */
	interface Props {
		open: boolean;
		candidates: DuplicateCandidate[];
		/** It's another one: carry on with the save. */
		onanother: () => void;
		/** Just open: the parent confirms, opens the item and drops the draft. */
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

	const reasonText = (c: DuplicateCandidate): string =>
		c.reasons.map((r) => REASON_WORDS[r]).join(' · ');
</script>

<Sheet bind:open title="You may already have this" {onclose}>
	<div class="flex flex-col gap-md">
		{#each candidates as candidate (candidate.id)}
			<div class="flex flex-col gap-sm">
				<DrawerList ariaLabel={candidate.name}>
					<ItemRow item={{ ...candidate, quantity: 1 }}>
						{#snippet detail()}
							<span class="block truncate text-label font-semibold text-brass-ink"
								>{reasonText(candidate)}</span
							>
						{/snippet}
					</ItemRow>
				</DrawerList>
				<div class="flex flex-wrap gap-sm">
					{@render action?.(candidate)}
					<Button variant="line" size="sm" onclick={() => onjustopen(candidate)}>Just open</Button>
				</div>
			</div>
		{/each}
		<Button variant="primary" onclick={onanother}>It's another one</Button>
	</div>
</Sheet>
