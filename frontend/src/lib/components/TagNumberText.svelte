<script lang="ts">
	/**
	 * A sentence whose printed tag numbers never break across lines ("001-⏎281"): each number sits
	 * in a no-wrap span. For toasts, dialogs and hints that name tag numbers.
	 */
	import { splitTagNumbers } from '$lib/utils/tagNumberText';

	let { text }: { text: string } = $props();

	const pieces = $derived(splitTagNumbers(text));
</script>

{#each pieces as piece, i (i)}{#if piece.tagNumber}<span class="whitespace-nowrap"
			>{piece.text}</span
		>{:else}{piece.text}{/if}{/each}
