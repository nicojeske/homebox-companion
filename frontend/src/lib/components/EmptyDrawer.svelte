<script lang="ts">
	/**
	 * The dashed card that stands in for an empty drawer list (Search, Home's Recently added): an icon in
	 * Faded Ink over a line or two saying why the list is empty and what fills it.
	 */
	import type { Snippet } from 'svelte';
	import type { PartIcon } from './partStyles';

	interface Props {
		icon: PartIcon;
		children: Snippet;
	}

	let { icon: Icon, children }: Props = $props();
</script>

<div
	class="flex flex-col items-center gap-sm rounded-card border border-dashed border-ink-pencil px-lg py-section text-center font-interface"
>
	<Icon size={24} class="text-ink-faded" aria-hidden="true" />
	{@render children()}
</div>
