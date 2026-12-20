<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A drawer (DESIGN.md, Components > Drawer list): a card-stock container (4px corners, 2px by
	 * 12px padding, no shadow) of DrawerEntry or DrawerField rows divided by 1px Ruled Lines.
	 * Put its guide words on the SectionTab above it.
	 */
	interface Props {
		ariaLabel?: string;
		children: Snippet;
	}

	let { ariaLabel, children }: Props = $props();
</script>

<ul
	class="divide-y divide-ruled-line rounded-card border border-card-edge bg-card-stock px-md py-hairline font-interface text-ink"
	aria-label={ariaLabel}
>
	{@render children()}
</ul>
