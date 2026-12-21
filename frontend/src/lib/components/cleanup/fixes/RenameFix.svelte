<script lang="ts">
	/**
	 * Vague name: Rename. Opens the item page's own inline edit of the name (the card's title is
	 * the input, so a refused or failed save shows where it always does). The problem clears when
	 * the saved name passes the rules: the block reads the item again after the write.
	 */
	import Button from '$lib/components/Button.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { FixProps } from './types';

	// This fix needs only the open item: `look` stays unread.
	let props: FixProps = $props();
	void (() => props);
</script>

<Button
	variant="line"
	size="sm"
	disabled={itemDetailWorkflow.openRowKey === 'name'}
	onclick={() => itemDetailWorkflow.openRow('name')}>Rename</Button
>
