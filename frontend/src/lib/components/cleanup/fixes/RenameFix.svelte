<script lang="ts">
	/**
	 * Vague name: Rename opens the item page's own inline edit of the name (the card's title is
	 * the input, so a refused or failed save shows where it always does). Beside it the Photo fix:
	 * Suggest from photos when the item has photos, Fix from a photo (take one first) when not.
	 * The problem clears when the saved name passes the rules: the block reads the item again
	 * after the write.
	 */
	import Button from '$lib/components/Button.svelte';
	import { fillPhotoCount } from '$lib/utils/photoFill';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { FixProps } from './types';
	import PickPhotoButton from './PickPhotoButton.svelte';

	// This fix needs only the open item: `look` stays unread.
	let props: FixProps = $props();
	void (() => props);

	const photos = $derived(itemDetailWorkflow.item ? fillPhotoCount(itemDetailWorkflow.item) : 0);
	const running = $derived(itemDetailWorkflow.fillStatus === 'running');
	const unavailable = $derived(itemDetailWorkflow.aiUnavailable);
</script>

<Button
	variant="line"
	size="sm"
	disabled={itemDetailWorkflow.openRowKey === 'name'}
	onclick={() => itemDetailWorkflow.openRow('name')}>Rename</Button
>
{#if photos > 0}
	<Button
		variant="line"
		size="sm"
		loading={running}
		disabled={running || unavailable !== null}
		onclick={() => void itemDetailWorkflow.runFill(photos, true)}>Suggest from photos</Button
	>
{:else}
	<PickPhotoButton label="Fix from a photo" />
{/if}
{#if unavailable}
	<span class="w-full text-caption text-ink-pencil">{unavailable}</span>
{/if}
