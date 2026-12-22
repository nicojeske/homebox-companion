<script lang="ts">
	import { Plus, Tag as TagIcon, X } from 'lucide-svelte';
	import {
		DASHED_CHIP,
		FIELD_LABEL,
		FIELD_LINE,
		FOCUS_RING,
		TOUCH_HIT_AREA,
	} from '$lib/components/partStyles';
	import { TagPicker } from '$lib/components/tag-picker';
	import { tagDirectory } from '$lib/services/tagCreate';
	import { tagStore } from '$lib/stores/tags.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import SourceChip from './SourceChip.svelte';
	import type { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';

	/**
	 * The Tags line (spec #42): the chosen Tags as chips; tap opens the shared `TagPicker` in
	 * edit mode (Recent Tags show while its box is empty). The check, Enter or a press outside
	 * keeps the picked Tags on the form, Esc discards what was changed.
	 *
	 * AI Tags (#116): one that matched an existing Tag fills as a chip with the AI chip; the
	 * rest are dashed "+ Tag" chips. One tap adds one (#187), creating the Tag if it is new; a name
	 * close to an existing Tag opens the picker with it instead.
	 */
	let { form }: { form: QuickAddForm } = $props();

	let open = $state(false);
	let offered = $state<string | undefined>(undefined);

	function openPicker(name?: string): void {
		// The picker starts from the Tags of now and would drop one still being created.
		if (form.isCreatingTag()) return;
		offered = name;
		open = true;
	}

	async function acceptOffer(name: string): Promise<void> {
		const result = await form.acceptTagOffer(name, tagDirectory);
		if (result === 'pick') openPicker(name);
		if (result === 'failed') showToast(`Could not add the tag "${name}". Try again.`, 'error');
	}

	// Save waits for the picker to hand its Tags over (a press on Save closes it).
	$effect(() => {
		form.setTagsEditing(open);
		return () => form.setTagsEditing(false);
	});
</script>

<div class="{FIELD_LINE} min-h-touch items-start border-b border-ruled-line py-xs lg:col-span-2">
	<span class={FIELD_LABEL}>Tags</span>
	{#if open}
		<TagPicker
			selected={form.tags}
			suggestions={form.tagOffers}
			initialName={offered}
			onsave={(ids) => {
				// The picker made any new Tag in Homebox before it answered: the store knows its name.
				const known = [...form.tags, ...tagStore.tags];
				form.setTags(
					ids.flatMap((id) => {
						const tag = known.find((t) => t.id === id);
						return tag ? [{ id, name: tag.name }] : [];
					})
				);
				open = false;
			}}
			oncancel={() => (open = false)}
		/>
	{:else}
		<div class="flex flex-col gap-xs">
			<button
				type="button"
				class="flex min-h-touch w-full min-w-0 items-center gap-sm rounded-tag text-left {FOCUS_RING}"
				aria-label="Edit Tags: {form.tags.length > 0
					? form.tags.map((t) => t.name).join(', ')
					: 'none'}"
				onclick={() => openPicker()}
			>
				{#if form.tags.length > 0}
					<ul class="flex flex-wrap gap-xs" aria-label="Tags">
						{#each form.tags as tag (tag.id)}
							<li
								class="inline-flex items-center gap-xs rounded-tag border border-card-edge bg-oak-raised px-sm py-hairline text-label text-ink"
							>
								<TagIcon size={12} class="text-ink-faded" />
								{tag.name}
								{#if form.isAiTag(tag.id)}<SourceChip source="ai" />{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<span class="text-label text-ink-pencil">No tags</span>
				{/if}
			</button>
			{#if form.tagOffers.length > 0}
				<ul class="flex flex-wrap gap-xs" aria-label="Suggested tags">
					{#each form.tagOffers as name (name)}
						<li class="inline-flex items-center gap-xs">
							<button
								type="button"
								class={DASHED_CHIP}
								disabled={form.isCreatingTag(name)}
								onclick={() => void acceptOffer(name)}
							>
								<Plus size={14} />
								{name}
							</button>
							<button
								type="button"
								class="relative rounded-tag p-xs text-ink-pencil hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
								onclick={() => form.dismissTagOffer(name)}
								aria-label="Dismiss suggested tag {name}"
							>
								<X size={14} />
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>
