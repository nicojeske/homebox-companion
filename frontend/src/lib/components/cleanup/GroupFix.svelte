<script lang="ts">
	/**
	 * The fix pane of a group (spec #45): who is in it and why, each member a link to its item page,
	 * and the kind's dismissal for the whole group. The kinds' own fixes (the compare of Likely
	 * duplicates, #157) plug in through `body`, drawn above the members. On the desk the pane closes
	 * with ×; the phone's fix is a pushed screen with Back instead.
	 */
	import type { Snippet } from 'svelte';
	import { X } from 'lucide-svelte';
	import type { ProblemGroup } from '$lib/api/cleanup';
	import Button from '$lib/components/Button.svelte';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { groupReasonText } from '$lib/cleanup/groups';
	import SharedAssetIdFix from './SharedAssetIdFix.svelte';

	interface Props {
		group: ProblemGroup;
		dismissLabel: string;
		/** The desk's ×. */
		onclose?: () => void;
		ondismiss: (group: ProblemGroup) => void;
		body?: Snippet<[ProblemGroup]>;
		/** A fix wrote (Shared asset ID): the host reads its list again. */
		onchanged?: () => void | Promise<void>;
	}

	let { group, dismissLabel, onclose, ondismiss, body, onchanged }: Props = $props();
</script>

<div class="flex flex-col gap-md">
	<div class="flex items-center justify-between gap-md">
		{#if body && group.kind === 'duplicate'}
			<span></span>
		{:else}
			<Button variant="line" size="sm" onclick={() => ondismiss(group)}>{dismissLabel}</Button>
		{/if}
		{#if onclose}
			<button
				type="button"
				onclick={onclose}
				class="btn-icon-touch text-ink-faded hover:text-ink"
				aria-label="Close"
				title="Close (Esc)"
			>
				<X size={20} />
			</button>
		{/if}
	</div>
	{#if body}{@render body(group)}{/if}
	{#if group.kind === 'shared_asset_id'}
		<SharedAssetIdFix {group} {onchanged} />
	{:else}
		<p class="text-label text-ink-faded">{groupReasonText(group)}</p>
		<DrawerList ariaLabel="Items in this group">
			{#each group.members as member (member.itemId)}
				<DrawerEntry
					name={member.name}
					sub={member.path.join(' › ')}
					subFromLeft
					callNumber={member.assetId || null}
					photo={thumbnailUrl(member.itemId, member.imageId)}
					href={resolveNavHref(`/items/${encodeURIComponent(member.itemId)}`)}
				/>
			{/each}
		</DrawerList>
	{/if}
</div>
