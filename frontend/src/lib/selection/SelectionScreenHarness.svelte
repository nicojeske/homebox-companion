<script lang="ts">
	/** A screen that owns a Selection, for `selectionScreen.component.test.ts`. */
	import { useSelectionScreen } from './selectionScreen.svelte';
	import type { Selection } from './selection.svelte';

	let { selection }: { selection: Selection<{ id: string }> } = $props();
	// svelte-ignore state_referenced_locally
	useSelectionScreen(selection, () => {});
</script>

<p>{selection.active ? `selecting ${selection.count}` : 'not selecting'}</p>
