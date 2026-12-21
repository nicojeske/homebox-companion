<script lang="ts">
	/** Test harness: the item card swapped by key, as One at a time and the Room walk do. */
	import ItemView from './ItemView.svelte';

	let { ids }: { ids: string[] } = $props();
	let at = $state(0);
</script>

<button type="button" onclick={() => (at += 1)}>Next</button>
{#key ids[at]}
	<ItemView itemId={ids[at]} layout="pane" ondeleted={() => {}} />
{/key}
