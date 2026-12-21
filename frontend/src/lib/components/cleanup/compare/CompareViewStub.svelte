<script lang="ts">
	/** Test stand-in for the compare view: lists the ids it was given, and its Not duplicates. */
	let { ids, onnotduplicates }: { ids: string[]; onnotduplicates?: () => void } = $props();
</script>

<div data-testid="compare-stub">{ids.join(',')}</div>
<button type="button" onclick={() => onnotduplicates?.()}>Not duplicates</button>
