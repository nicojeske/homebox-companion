<script lang="ts">
	/** Test stand-in for the location picker sheet: records excludeId and offers Attic and Top level. */
	let {
		open = $bindable(),
		onpick,
		ontoplevel,
		excludeId,
	}: {
		open: boolean;
		onpick: (id: string) => Promise<boolean>;
		ontoplevel?: () => Promise<boolean>;
		excludeId?: string | null;
	} = $props();
</script>

{#if open}
	<div data-testid="picker" data-exclude={excludeId}>
		<button type="button" onclick={async () => (await onpick('attic')) && (open = false)}
			>Pick Attic</button
		>
		{#if ontoplevel}
			<button type="button" onclick={async () => (await ontoplevel()) && (open = false)}
				>Pick Top level</button
			>
		{/if}
	</div>
{/if}
