<script lang="ts">
	import { Tag as TagIcon } from 'lucide-svelte';
	import type { ItemTagRef } from '$lib/types';

	/**
	 * The item's Tags as read-only chips, first in the Details (spec #40). The tag picker
	 * (#86) replaces this component: tapping the chips opens it as an edit.
	 */
	interface Props {
		tags: ItemTagRef[];
	}

	let { tags }: Props = $props();
</script>

<div class="grid min-h-touch grid-cols-[120px_1fr] items-center border-b border-ruled-line py-sm">
	<span class="text-label text-ink-faded">Tags</span>
	{#if tags.length > 0}
		<ul class="flex flex-wrap gap-xs" aria-label="Tags">
			{#each tags as tag (tag.id)}
				<li
					class="inline-flex items-center gap-xs rounded-tag border border-card-edge bg-oak-raised px-sm py-hairline text-label text-ink"
				>
					<TagIcon size={12} class="text-ink-faded" />
					{tag.name}
				</li>
			{/each}
		</ul>
	{:else}
		<span class="text-label text-ink-pencil">No tags</span>
	{/if}
</div>
