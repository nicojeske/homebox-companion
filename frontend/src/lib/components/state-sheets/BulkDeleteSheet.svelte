<script lang="ts">
	import { Trash2 } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import Sheet from '$lib/components/Sheet.svelte';

	/**
	 * The bulk Delete sheet (spec #44, Delete): the count and the first three names as a question,
	 * Mark gone instead (prominent; `onmarkgone` opens the Gone sheet for the same selection) and
	 * Delete in Late Red. No typed confirmation, no Undo afterwards. `ondelete` starts the run
	 * (the runner's progress and result sheet take over), so the sheet closes at once.
	 */
	interface Props {
		open: boolean;
		/** The selected items' names, in list order. */
		names: string[];
		/** How many of them carry an asset tag (they become spare asset tags). */
		taggedCount: number;
		onmarkgone: () => void;
		ondelete: () => void;
	}

	let { open = $bindable(), names, taggedCount, onmarkgone, ondelete }: Props = $props();

	const question = $derived.by(() => {
		const shown = names.slice(0, 3);
		const more = names.length - shown.length;
		if (more > 0) return `Delete ${shown.join(', ')} and ${more} more?`;
		if (shown.length < 2) return `Delete ${shown.join('')}?`;
		return `Delete ${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}?`;
	});
	const tagLine = $derived(
		taggedCount === 1
			? '1 asset tag becomes a spare asset tag.'
			: `${taggedCount} asset tags become spare asset tags.`
	);

	function markGone(): void {
		open = false;
		onmarkgone();
	}

	function remove(): void {
		open = false;
		ondelete();
	}
</script>

<Sheet bind:open title="Delete">
	<div class="space-y-lg">
		<p class="text-body font-bold">{question}</p>
		<p class="text-body">Delete is for mistakes and duplicates. Did they leave the household?</p>
		{#if taggedCount > 0}
			<p class="text-body text-ink-faded">{tagLine}</p>
		{/if}
		<p class="text-label text-ink-faded">Deleting cannot be undone.</p>
		<div class="flex flex-col gap-md">
			<Button full onclick={markGone}>Mark gone instead</Button>
			<Button full variant="danger" onclick={remove}>
				<Trash2 size={16} />
				Delete
			</Button>
		</div>
	</div>
</Sheet>
