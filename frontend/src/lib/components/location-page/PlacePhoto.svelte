<script lang="ts">
	/**
	 * A fluid square photo for the page's cells and strips: the thumbnail, or the no-photo mark (a
	 * dashed tile with the crossed-out image glyph). Real photos are never tinted or filtered.
	 */
	import { ImageOff } from 'lucide-svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';

	interface Props {
		itemId: string;
		imageId: string | null;
		alt?: string;
	}

	let { itemId, imageId, alt = '' }: Props = $props();

	let failed = $state<string | null>(null);
	const src = $derived(thumbnailUrl(itemId, imageId));
	const showing = $derived(!!src && failed !== src);
</script>

{#if showing}
	<img
		{src}
		{alt}
		class="aspect-square w-full rounded-tag object-cover"
		draggable="false"
		onerror={() => (failed = src)}
	/>
{:else}
	<span
		class="grid aspect-square w-full place-items-center rounded-tag border border-dashed border-ink-pencil bg-tab-ledge text-ink-faded"
		aria-hidden="true"
	>
		<ImageOff size={20} />
	</span>
{/if}
