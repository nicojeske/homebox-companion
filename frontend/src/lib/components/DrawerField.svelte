<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A key and value row in a DrawerList (DESIGN.md, Components > Drawer list: the item page's
	 * details drawer): a 110px Label column, the typed value, an optional action on the right
	 * (e.g. a text Button "Reprint"), 46px tall.
	 */
	interface Props {
		label: string;
		/** Plain typed value; use `children` for anything richer (tag pills, links). */
		value?: string;
		children?: Snippet;
		action?: Snippet;
	}

	let { label, value, children, action }: Props = $props();
</script>

<li class="grid min-h-[46px] grid-cols-[110px_1fr_auto] items-center gap-sm">
	<span class="text-label text-ink-faded">{label}</span>
	<span class="min-w-0 font-record text-typed-entry text-ink">
		{#if children}{@render children()}{:else}{value}{/if}
	</span>
	{#if action}{@render action()}{:else}<span></span>{/if}
</li>
