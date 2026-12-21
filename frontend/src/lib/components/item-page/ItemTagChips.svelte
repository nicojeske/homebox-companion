<script lang="ts">
	import { Pencil, Plus, Tag as TagIcon, X } from 'lucide-svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { TagPicker } from '$lib/components/tag-picker';
	import { device } from '$lib/stores/device.svelte';
	import { itemDetailWorkflow, TAGS_ROW } from '$lib/workflows/item-detail.svelte';
	import type { ItemTagRef } from '$lib/types';

	/**
	 * The item's Tags, first in the Details (spec #40). Read state: the chips (one button; tap
	 * opens the picker as the page's one open row, `TAGS_ROW`). Open: the shared `TagPicker`;
	 * check or a press outside saves the exact `tagIds` list, Esc discards.
	 *
	 * `suggestions` (AI Tag names, #93) show as dashed "+ name" chips; pressing one opens the
	 * picker and offers that name through the picker's `addByName` (an existing Tag it normalises to
	 * is added; otherwise the Create row shows, flagged when close to an existing Tag).
	 */
	interface Props {
		tags: ItemTagRef[];
		suggestions?: string[];
		/** x on a suggested chip (#93): the caller drops that name from `suggestions`. */
		ondismiss?: (name: string) => void;
	}

	let { tags, suggestions = [], ondismiss }: Props = $props();

	const open = $derived(itemDetailWorkflow.openRowKey === TAGS_ROW);
	let offered = $state<string | undefined>(undefined);

	function openPicker(name?: string): void {
		offered = name;
		itemDetailWorkflow.openRow(TAGS_ROW);
	}
</script>

<div
	class="grid min-h-touch items-start border-b border-ruled-line py-sm {open
		? 'grid-cols-1 gap-xs md:grid-cols-[120px_minmax(0,1fr)]'
		: 'grid-cols-[120px_minmax(0,1fr)]'}"
>
	<span class="pt-gutter text-label text-ink-faded">Tags</span>
	{#if open}
		<TagPicker
			selected={tags}
			{suggestions}
			initialName={offered}
			error={itemDetailWorkflow.rowError}
			saving={itemDetailWorkflow.rowSaving}
			onsave={(ids) => void itemDetailWorkflow.saveTags(ids)}
			oncancel={() => itemDetailWorkflow.closeRow()}
		/>
	{:else}
		<div class="flex flex-col gap-xs">
			<button
				type="button"
				class="group flex min-h-touch w-full min-w-0 items-center justify-between gap-sm rounded-tag text-left {FOCUS_RING}"
				onclick={() => openPicker()}
				aria-label="Edit Tags: {tags.length > 0 ? tags.map((t) => t.name).join(', ') : 'none'}"
			>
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
				<Pencil
					size={14}
					class="shrink-0 text-ink-pencil transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 {device.isMouse
						? 'opacity-0'
						: 'opacity-60'}"
				/>
			</button>
			{#if suggestions.length > 0}
				<ul class="flex flex-wrap gap-xs" aria-label="Suggested tags">
					{#each suggestions as name (name)}
						<li class="inline-flex items-center gap-xs">
							<button
								type="button"
								class="inline-flex min-h-9 items-center gap-xs rounded-control border border-dashed border-ink-pencil px-md text-label font-semibold text-ink-faded hover:text-ink {FOCUS_RING}"
								onclick={() => openPicker(name)}
							>
								<Plus size={14} />
								{name}
							</button>
							{#if ondismiss}
								<button
									type="button"
									class="relative rounded-tag p-xs text-ink-pencil hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
									onclick={() => ondismiss(name)}
									aria-label="Dismiss suggested tag {name}"
								>
									<X size={14} />
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>
