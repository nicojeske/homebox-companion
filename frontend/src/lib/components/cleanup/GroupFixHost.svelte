<script lang="ts">
	/**
	 * The fix pane of one group, whatever its kind (spec #45): Messy locations and Messy tags have
	 * their own panes, the rest (Likely duplicates with Compare, Shared asset ID) go through
	 * `GroupFix`. Cleanup's desk and One at a time both render this, so a new group kind is added
	 * here once. The host does the writes through the page workflow; `onafterchange` is what each
	 * screen does once the list is read again (the desk leaves a group that is gone, One at a time
	 * moves on).
	 */
	import type { ProblemGroup } from '$lib/api/cleanup';
	import type { CleanupPage } from '$lib/workflows/cleanup.svelte';
	import { locationMergeFlow } from '$lib/workflows/locationMerge.svelte';
	import { tagMergeFlow } from '$lib/workflows/tagMerge.svelte';
	import GroupFix from './GroupFix.svelte';
	import LocationGroupFix from './LocationGroupFix.svelte';
	import TagGroupFix from './TagGroupFix.svelte';
	import CompareView from './compare/CompareView.svelte';

	interface Props {
		page: CleanupPage;
		group: ProblemGroup;
		dismissLabel: string;
		/** The desk's ×. */
		onclose?: () => void;
		ondismiss: () => void;
		/** A write went through and the list is read again. */
		onafterchange: () => void | Promise<void>;
		/** Compare's Keep finished. */
		onkept: () => void;
	}

	let { page, group, dismissLabel, onclose, ondismiss, onafterchange, onkept }: Props = $props();

	async function reloadThenAfter(): Promise<void> {
		await page.reload();
		await onafterchange();
	}
</script>

{#if group.kind === 'location'}
	<LocationGroupFix
		{group}
		{dismissLabel}
		{onclose}
		ondismiss={() => ondismiss()}
		onrename={(id, name) => page.renameLocation(id, name)}
		ondelete={(id) => page.deleteLocation(id)}
		onchanged={reloadThenAfter}
		onmerge={(ids) => void locationMergeFlow.start(ids)}
	/>
{:else if group.kind === 'messy_tag'}
	<TagGroupFix
		{group}
		{dismissLabel}
		{onclose}
		ondismiss={() => ondismiss()}
		onrename={(tagId, name) => page.renameTag(tagId, name)}
		onmerge={(ids) => void tagMergeFlow.start(ids)}
		ondelete={async (tagId) => {
			await page.deleteTag(tagId);
			await onafterchange();
		}}
	/>
{:else}
	<GroupFix
		{group}
		{dismissLabel}
		{onclose}
		ondismiss={() => ondismiss()}
		onchanged={reloadThenAfter}
	>
		{#snippet body(open)}
			{#if open.kind === 'duplicate'}
				<CompareView
					ids={open.members.map((m) => m.itemId)}
					onchange={() => void page.reload()}
					onnotduplicates={() => ondismiss()}
					{onkept}
				/>
			{/if}
		{/snippet}
	</GroupFix>
{/if}
