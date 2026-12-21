<script lang="ts">
	/** Test stand-in for the location picker sheet: one button picks Attic. */
	let { open = $bindable(), onpick }: { open: boolean; onpick: (id: string) => Promise<boolean> } =
		$props();
</script>

{#if open}
	<button type="button" onclick={async () => (await onpick('b')) && (open = false)}
		>Pick Attic</button
	>
{/if}
