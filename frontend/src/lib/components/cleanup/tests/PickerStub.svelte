<script lang="ts">
	/** Test stand-in for the location picker sheet: records the catch-all flag and picks Shelf. */
	let {
		open,
		excludeCatchAll,
		onpick,
	}: {
		open: boolean;
		excludeCatchAll?: boolean;
		onpick: (id: string) => Promise<boolean>;
	} = $props();
</script>

{#if open}
	<div data-testid="picker" data-catch-all={excludeCatchAll ? 'excluded' : 'kept'}>
		<button type="button" onclick={() => void onpick('shelf')}>Shelf</button>
	</div>
{/if}
