<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A ruled field line on a full card (DESIGN.md, Components > Index card): a 120px Label
	 * column and the typed value (Courier Prime 700, 15px), over a 1px Ruled Line.
	 */
	interface Props {
		label: string;
		/** Plain typed value; use `children` for anything richer. */
		value?: string;
		children?: Snippet;
	}

	let { label, value, children }: Props = $props();
</script>

<div
	class="grid min-h-[34px] grid-cols-[120px_1fr] items-center border-b border-ruled-line text-label text-ink-faded"
>
	<span>{label}</span>
	<span class="font-record text-typed-entry text-ink">
		{#if children}{@render children()}{:else}{value}{/if}
	</span>
</div>
