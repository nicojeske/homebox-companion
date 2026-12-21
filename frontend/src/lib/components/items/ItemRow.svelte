<script lang="ts">
	/**
	 * The shared item row (spec #41, Rows): DESIGN.md's drawer list entry for an item, used by
	 * Search, Home's Recently added and the item pickers. The 42px photo (loaded here), the typed
	 * name with a quantity pill, the path cut from the left, the call number, and the mini stamp
	 * when the item is away from home (blue Lent / Due today, red Overdue, grey Gone with the name
	 * struck through). A search hit adds its match line ("Serial: XK-22", the match highlighted)
	 * when the best match is outside the name and path; `detail` replaces that third line (the
	 * Lent out view's loan line). Put it in a DrawerList.
	 */
	import type { Snippet } from 'svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import DrawerEntry, { type EntryCheck } from '$lib/components/DrawerEntry.svelte';
	import { matchLineFor, miniStampFor, pathLine, type RowItem } from './itemRow';
	import { thumbnailUrl } from './thumbnails.svelte';

	interface Props {
		item: RowItem;
		href?: string;
		onclick?: () => void;
		/** The open row (brass wash). */
		selected?: boolean;
		/** A third line instead of the match line. */
		detail?: Snippet;
		/** A short label after the path, e.g. "not tagged" (the item pickers). */
		mark?: string | null;
		/** The path's segments are links to their location pages (Search); the item's path is locations only. */
		pathLinks?: boolean;
		/** The selection check (Search, spec #44). */
		check?: EntryCheck;
		/** Press and hold (enters select mode on the phone). */
		onlongpress?: () => void;
	}

	let {
		item,
		href,
		onclick,
		selected = false,
		detail,
		mark = null,
		pathLinks = false,
		check,
		onlongpress,
	}: Props = $props();

	const stamp = $derived(miniStampFor(item.state));
	const match = $derived(matchLineFor(item));
	const photo = $derived(thumbnailUrl(item.id, item.thumbnailId));
	const subLinks = $derived(
		pathLinks
			? item.path.map((s) => ({
					name: s.name,
					href: resolveNavHref(`/locations/${encodeURIComponent(s.id)}`),
				}))
			: undefined
	);
</script>

{#snippet matchLine()}
	{#if detail}
		{@render detail()}
	{:else if match}
		<span class="block truncate text-label text-ink-faded" data-testid="match-line"
			>{match.label}:
			<span class="font-record"
				>{#each match.parts as part, i (i)}{#if part.match}<mark
							class="bg-transparent font-bold text-ink">{part.text}</mark
						>{:else}{part.text}{/if}{/each}</span
			></span
		>
	{/if}
{/snippet}

<DrawerEntry
	name={item.name}
	sub={pathLine(item.path)}
	subFromLeft
	{subLinks}
	callNumber={item.assetId}
	quantity={item.quantity}
	{photo}
	{href}
	{onclick}
	{selected}
	{mark}
	{stamp}
	{check}
	{onlongpress}
	struck={item.state.status === 'gone'}
	detail={detail || match ? matchLine : undefined}
/>
