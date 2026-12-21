<script lang="ts">
	import Sheet from '$lib/components/Sheet.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import type { TagRef } from '$lib/services/tagWriter';

	/**
	 * Bulk Remove tag (spec #44): the Tags on the selection, each with how many of the items carry
	 * it ("on 7"). Choosing one hands it to `onpick` and closes the sheet.
	 */
	interface Props {
		open: boolean;
		/** A summary of the selection ("8 items"), shown under the title. */
		itemName: string;
		tags: (TagRef & { count: number })[];
		onpick: (tag: TagRef) => void;
	}

	let { open = $bindable(), itemName, tags, onpick }: Props = $props();

	function pick(tag: TagRef): void {
		open = false;
		onpick({ id: tag.id, name: tag.name });
	}
</script>

<Sheet bind:open title="Remove tag">
	<div class="space-y-md">
		<p class="text-label text-ink-faded">{itemName}</p>
		{#if tags.length === 0}
			<p class="text-body text-ink-faded">None of these items has a tag.</p>
		{:else}
			<ul class="divide-y divide-card-edge rounded-control border border-card-edge">
				{#each tags as tag (tag.id)}
					<li>
						<button
							type="button"
							class="flex min-h-touch w-full items-center gap-sm px-md py-sm text-left hover:bg-oak-raised {FOCUS_RING}"
							onclick={() => pick(tag)}
						>
							<span class="min-w-0 flex-1 truncate text-body font-bold">{tag.name}</span>
							<span class="text-label text-ink-faded">on {tag.count}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</Sheet>
