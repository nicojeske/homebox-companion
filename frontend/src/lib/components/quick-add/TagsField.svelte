<script lang="ts">
	import { Tag as TagIcon } from 'lucide-svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { TagPicker } from '$lib/components/tag-picker';
	import { tagStore } from '$lib/stores/tags.svelte';
	import type { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';

	/**
	 * The Tags line (spec #42): the chosen Tags as chips; tap opens the shared `TagPicker` in
	 * edit mode (Recent Tags show while its box is empty). The check, Enter or a press outside
	 * keeps the picked Tags on the form, Esc discards what was changed.
	 */
	let { form }: { form: QuickAddForm } = $props();

	let open = $state(false);
</script>

<div
	class="grid min-h-touch items-start border-b border-ruled-line py-xs lg:col-span-2 {open
		? 'grid-cols-1 gap-xs md:grid-cols-[120px_minmax(0,1fr)]'
		: 'grid-cols-[120px_minmax(0,1fr)]'}"
>
	<span class="pt-md text-label text-ink-faded">Tags</span>
	{#if open}
		<TagPicker
			selected={form.tags}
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
		<button
			type="button"
			class="flex min-h-touch w-full min-w-0 items-center gap-sm rounded-tag text-left {FOCUS_RING}"
			aria-label="Edit Tags: {form.tags.length > 0
				? form.tags.map((t) => t.name).join(', ')
				: 'none'}"
			onclick={() => (open = true)}
		>
			{#if form.tags.length > 0}
				<ul class="flex flex-wrap gap-xs" aria-label="Tags">
					{#each form.tags as tag (tag.id)}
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
		</button>
	{/if}
</div>
