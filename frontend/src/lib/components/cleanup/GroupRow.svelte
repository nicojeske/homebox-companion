<script lang="ts">
	/**
	 * One group row of a desk kind's list (spec #45): "3 items: USB-C Kabel" with why they are
	 * linked, the first member's photo and place, and a button beside it that dismisses the whole
	 * group in its kind's words. The row opens the group's fix pane.
	 */
	import { EyeOff } from 'lucide-svelte';
	import type { ProblemGroup } from '$lib/api/cleanup';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { groupReasonText, groupTitle } from '$lib/cleanup/groups';

	interface Props {
		group: ProblemGroup;
		href: string;
		/** The kind's dismissal words ("Not duplicates"). */
		dismissLabel: string;
		selected?: boolean;
		ondismiss: () => void;
		busy?: boolean;
	}

	let { group, href, dismissLabel, selected = false, ondismiss, busy = false }: Props = $props();

	const title = $derived(groupTitle(group));
	const first = $derived(group.members[0]);
</script>

{#snippet dismissButton()}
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
	sub={groupReasonText(group)}
	photo={first ? thumbnailUrl(first.itemId, first.imageId) : null}
	{href}
	{selected}
	action={dismissButton}
/>
