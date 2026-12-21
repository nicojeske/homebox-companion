<script lang="ts">
	/**
	 * One group row of a desk kind's list (spec #45): "3 items: USB-C Kabel" with why they are
	 * linked, the first member's photo and place, and a button beside it that dismisses the whole
	 * group in its kind's words. The row opens the group's fix pane.
	 */
	import { EyeOff, Trash2 } from 'lucide-svelte';
	import type { ProblemGroup } from '$lib/api/cleanup';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { groupSubline, groupTitle } from '$lib/cleanup/groups';

	interface Props {
		group: ProblemGroup;
		href: string;
		/** The kind's dismissal words ("Not duplicates"). */
		dismissLabel: string;
		selected?: boolean;
		ondismiss: () => void;
		/** An Unused tag's Delete, straight from the list (no confirm: nothing carries it). */
		ondelete?: () => void;
		busy?: boolean;
	}

	let {
		group,
		href,
		dismissLabel,
		selected = false,
		ondismiss,
		ondelete,
		busy = false,
	}: Props = $props();

	const title = $derived(groupTitle(group));
	const first = $derived(group.members[0]);
</script>

{#snippet dismissButton()}
	{#if ondelete}
		<button
			type="button"
			onclick={ondelete}
			disabled={busy}
			aria-label="Delete {title}"
			title="Delete"
			class="btn-icon-touch shrink-0 text-late-red hover:text-ink disabled:opacity-50 {FOCUS_RING}"
		>
			<Trash2 size={18} aria-hidden="true" />
		</button>
	{/if}
	<button
		type="button"
		onclick={ondismiss}
		disabled={busy}
		aria-label="{dismissLabel}: {title}"
		title={dismissLabel}
		class="btn-icon-touch shrink-0 text-ink-faded hover:text-ink disabled:opacity-50 {FOCUS_RING}"
	>
		<EyeOff size={18} aria-hidden="true" />
	</button>
{/snippet}

<DrawerEntry
	name={title}
	sub={groupSubline(group)}
	photo={first ? thumbnailUrl(first.itemId, first.imageId) : null}
	{href}
	{selected}
	action={dismissButton}
/>
