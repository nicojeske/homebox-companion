<script lang="ts">
	import Sheet from '$lib/components/Sheet.svelte';
	import TagPicker from '$lib/components/tag-picker/TagPicker.svelte';
	import { tagStore } from '$lib/stores/tags.svelte';
	import type { TagRef } from '$lib/services/tagWriter';

	/**
	 * Bulk Add tag (spec #44): the Tag picker in one-Tag mode inside a sheet. Picking an existing
	 * Tag or creating a new one hands it to `onpick` with its name; true closes the sheet.
	 */
	interface Props {
		open: boolean;
		/** A summary of the selection ("12 items"), shown under the title. */
		itemName: string;
		onpick: (tag: TagRef) => Promise<boolean> | boolean | void;
	}

	let { open = $bindable(), itemName, onpick }: Props = $props();

	async function picked(ids: string[]): Promise<void> {
		const tag = tagStore.tags.find((t) => t.id === ids[0]);
		if (!tag) return;
		if ((await onpick({ id: tag.id, name: tag.name })) !== false) open = false;
	}
</script>

<Sheet bind:open title="Add tag">
	<div class="space-y-md">
		<p class="text-label text-ink-faded">{itemName}</p>
		<TagPicker
			single
			selected={[]}
			onsave={(ids) => void picked(ids)}
			oncancel={() => (open = false)}
		/>
	</div>
</Sheet>
