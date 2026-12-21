<script lang="ts">
	/**
	 * One problem row (Cleanup lists): photo, name, path and asset ID, as the shared item row; a
	 * Vague name says why on a third line. The row opens the item's fix pane; the button beside it
	 * dismisses the problem with its kind's words.
	 */
	import { EyeOff } from 'lucide-svelte';
	import type { ProblemRow } from '$lib/api/cleanup';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { kindOfProblem } from '$lib/cleanup/kinds';

	interface Props {
		row: ProblemRow;
		href: string;
		selected?: boolean;
		ondismiss: () => void;
		busy?: boolean;
	}

	let { row, href, selected = false, ondismiss, busy = false }: Props = $props();

	const kind = $derived(kindOfProblem(row.kind));
</script>

{#snippet why()}
	{#if row.reason}
		<span class="block truncate text-label text-ink-faded" data-testid="row-reason"
			>Why: {row.reason}</span
		>
	{/if}
{/snippet}

{#snippet dismissButton()}
	<button
		type="button"
		onclick={ondismiss}
		disabled={busy}
		aria-label="{kind.dismissLabel}: {row.name}"
		title={kind.dismissLabel}
		class="btn-icon-touch shrink-0 text-ink-faded hover:text-ink disabled:opacity-50 {FOCUS_RING}"
	>
		<EyeOff size={18} aria-hidden="true" />
	</button>
{/snippet}

<DrawerEntry
	name={row.name}
	sub={row.path.join(' › ')}
	subFromLeft
	callNumber={row.assetId || null}
	photo={thumbnailUrl(row.itemId, row.imageId)}
	{href}
	{selected}
	detail={row.reason ? why : undefined}
	action={dismissButton}
/>
