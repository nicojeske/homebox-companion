<script lang="ts">
	/**
	 * The fix pane of a Messy tags group (spec #45): each Tag of the set (or the one Unused tag) with
	 * how many items carry it, **Rename** inline (the server refuses a name another Tag has) and
	 * **Delete** (the confirm names the count: "Remove Cabels from 3 items and delete it?"), and
	 * Leave it for the whole group, and the merge buttons: **Merge these n** (a set) and **Merge with
	 * another tag...** (any Tag, also an Unused one), which open the merge flow (`MergeFlowSheet`). On the desk the pane closes
	 * with ×; the phone's fix is a pushed screen with Back instead.
	 */
	import { X } from 'lucide-svelte';
	import type { ProblemGroup, TagMember } from '$lib/api/cleanup';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { groupReasonText, itemCountText } from '$lib/cleanup/groups';
	import { showToast } from '$lib/stores/ui.svelte';
	import { errorMessage } from '$lib/utils/errorMessage';

	interface Props {
		group: ProblemGroup;
		dismissLabel: string;
		onclose?: () => void;
		ondismiss: (group: ProblemGroup) => void;
		onrename: (tagId: string, name: string) => Promise<unknown>;
		ondelete: (tagId: string) => Promise<unknown>;
		/** Open the merge flow with these Tags ticked. */
		onmerge: (tagIds: string[]) => void;
	}

	let { group, dismissLabel, onclose, ondismiss, onrename, ondelete, onmerge }: Props = $props();

	let renaming = $state<{ tagId: string; name: string } | null>(null);
	let deleting = $state<TagMember | null>(null);
	let busy = $state(false);

	const message = (tag: TagMember) =>
		tag.itemCount > 0
			? `Remove ${tag.name} from ${itemCountText(tag.itemCount).toLowerCase()} and delete it?`
			: `Delete ${tag.name}?`;

	async function saveRename(): Promise<void> {
		if (!renaming || busy) return;
		busy = true;
		try {
			await onrename(renaming.tagId, renaming.name);
			renaming = null;
		} catch (err) {
			showToast(errorMessage(err, 'Could not rename the Tag'), 'error');
		} finally {
			busy = false;
		}
	}

	async function confirmDelete(): Promise<void> {
		const tag = deleting;
		if (!tag || busy) return;
		busy = true;
		try {
			await ondelete(tag.tagId);
			deleting = null;
		} catch (err) {
			deleting = null;
			showToast(errorMessage(err, 'Could not delete the Tag'), 'error');
		} finally {
			busy = false;
		}
	}
</script>

<div class="flex flex-col gap-md">
	<div class="flex items-center justify-between gap-md">
		<Button variant="line" size="sm" onclick={() => ondismiss(group)}>{dismissLabel}</Button>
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
	<p class="text-label text-ink-faded">{groupReasonText(group)}</p>
	<div class="flex flex-wrap gap-sm">
		{#if (group.tags ?? []).length > 1}
			<Button size="sm" onclick={() => onmerge((group.tags ?? []).map((t) => t.tagId))}
				>Merge these {(group.tags ?? []).length}</Button
			>
		{/if}
		<Button
			variant="line"
			size="sm"
			onclick={() => onmerge((group.tags ?? []).slice(0, 1).map((t) => t.tagId))}
			>Merge with another tag…</Button
		>
	</div>
	<ul class="flex flex-col gap-sm" aria-label="Tags in this group">
		{#each group.tags ?? [] as tag (tag.tagId)}
			<li class="flex flex-col gap-sm rounded-control border border-card-edge bg-card-stock p-md">
				{#if renaming?.tagId === tag.tagId}
					<form
						class="flex flex-wrap items-center gap-sm"
						onsubmit={(e) => {
							e.preventDefault();
							void saveRename();
						}}
					>
						<input
							aria-label="New name for {tag.name}"
							class="min-h-touch min-w-0 flex-1 rounded-control border border-card-edge bg-oak-raised px-md text-body text-ink"
							bind:value={renaming.name}
						/>
						<Button type="submit" size="sm" disabled={busy || !renaming.name.trim()}>Save</Button>
						<Button variant="line" size="sm" onclick={() => (renaming = null)}>Cancel</Button>
					</form>
				{:else}
					<div class="flex items-baseline justify-between gap-md">
						<span class="font-typed text-body font-bold text-ink">{tag.name}</span>
						<span class="text-label text-ink-faded">{itemCountText(tag.itemCount)}</span>
					</div>
					<div class="flex flex-wrap gap-sm">
						<Button
							variant="line"
							size="sm"
							onclick={() => (renaming = { tagId: tag.tagId, name: tag.name })}>Rename</Button
						>
						<Button variant="danger" size="sm" onclick={() => (deleting = tag)}>Delete</Button>
					</div>
				{/if}
			</li>
		{/each}
	</ul>
</div>

<ConfirmDialog
	open={deleting !== null}
	title="Delete this Tag?"
	message={deleting ? message(deleting) : ''}
	confirmLabel="Delete"
	danger
	onConfirm={() => void confirmDelete()}
	onCancel={() => (deleting = null)}
/>
