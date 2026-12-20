<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A needs-a-look note (DESIGN.md, Components > Needs-a-look note): a card-stock block with a 1px
	 * dashed Pencil border and 4px corners. A sentence names the suspected problem (the other item
	 * in bold), then a line Button and a text Button.
	 */
	interface Props {
		/** The sentence; wrap the other item in <b>. */
		children: Snippet;
		/** Usually `<Button variant="line">` then `<Button variant="text">`. */
		actions?: Snippet;
	}

	let { children, actions }: Props = $props();
</script>

<div
	class="rounded-card border border-dashed border-ink-pencil bg-card-stock p-gutter font-interface text-body text-ink"
>
	<p>{@render children()}</p>
	{#if actions}
		<div class="mt-sm flex flex-wrap items-center gap-gutter">{@render actions()}</div>
	{/if}
</div>
