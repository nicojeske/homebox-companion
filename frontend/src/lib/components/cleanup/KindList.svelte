<script lang="ts">
	/**
	 * One kind's list (spec #45): walk kinds under Room headers with their counts (an item directly
	 * in a Room sits under it), Vague names as a plain list whose rows say why. A row opens the
	 * item's fix pane; the button beside it dismisses. A desk kind of groups lists its groups
	 * (`GroupRow`); desk kinds not built yet say so.
	 */
	import { Check } from 'lucide-svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import DrawerSkeleton from '$lib/components/DrawerSkeleton.svelte';
	import EmptyDrawer from '$lib/components/EmptyDrawer.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import type { EntryCheck } from '$lib/components/DrawerEntry.svelte';
	import SelectionHeaderButton from '$lib/components/selection/SelectionHeaderButton.svelte';
	import type { CleanupSelection } from '$lib/cleanup/cleanupSelection.svelte';
	import { cleanupHref } from '$lib/cleanup/kinds';
	import { walkHref } from '$lib/cleanup/rooms';
	import { oneAtATimeHref } from '$lib/cleanup/queue';
	import Chip from '$lib/components/Chip.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { device } from '$lib/stores/device.svelte';
	import type { CleanupPage } from '$lib/workflows/cleanup.svelte';
	import CleanupRow from './CleanupRow.svelte';
	import GroupRow from './GroupRow.svelte';

	interface Props {
		page: CleanupPage;
		/** The open row (fix pane). */
		openId?: string | null;
		ondismiss: (id: string) => void;
		/** Delete an Unused tag (Messy tags) straight from its row. */
		ondeleteunused?: (tagId: string) => void;
		/** Merge any... at the top of Messy tags: open the merge flow with nothing picked. */
		onmergeany?: () => void;
		/** Select, checkboxes and Select all (spec #45); without it the list is not selectable. */
		selecting?: CleanupSelection;
	}

	let { page, openId = null, ondismiss, ondeleteunused, onmergeany, selecting }: Props = $props();

	const kind = $derived(page.kind);
	const href = (itemId: string) =>
		resolveNavHref(cleanupHref(page.kindId ?? undefined, itemId, page.scope));

	type Row = (typeof page.rows)[number];

	/** From 1024px a checkbox column; below it select mode with round checks (long press enters). */
	const desk = $derived(device.isWide);
	const selection = $derived(selecting?.selection);

	function checkFor(row: Row): EntryCheck | undefined {
		if (!selecting || !selection) return undefined;
		if (desk) {
			return {
				kind: 'box',
				ticked: selection.has(row.itemId),
				ontoggle: (shift) =>
					shift ? selecting.range(page.orderedRows, row) : selecting.toggle(row),
			};
		}
		if (selection.active) {
			return {
				kind: 'round',
				ticked: selection.has(row.itemId),
				ontoggle: () => selecting.toggle(row),
			};
		}
		return undefined;
	}
</script>

{#snippet rowOf(row: Row)}
	<CleanupRow
		{row}
		href={href(row.itemId)}
		selected={openId === row.itemId}
		ondismiss={() => ondismiss(row.itemId)}
		check={checkFor(row)}
		onlongpress={selecting && !desk && !selection?.active ? () => selecting.toggle(row) : undefined}
	/>
{/snippet}

{#snippet oneByOne(roomId: string | null, n: number)}
	{#if kind}
		<Chip
			href={resolveNavHref(oneAtATimeHref({ kinds: [kind.id], room: roomId, in: page.scope }))}
			ariaLabel={roomId ? `1 by 1 in this room` : `All ${n} one at a time`}
			>{roomId ? '1 by 1' : `All ${n} one at a time`}</Chip
		>
	{/if}
{/snippet}

{#snippet selectAll(rows: Row[])}
	{#if selecting && (desk || selection?.active)}
		<SelectionHeaderButton
			label={selecting.groupTicked(rows) ? 'Clear all' : 'Select all'}
			onclick={() =>
				selecting.groupTicked(rows) ? selecting.clearGroup(rows) : selecting.selectGroup(rows)}
		/>
	{/if}
{/snippet}

{#if kind}
	<div class="flex flex-col gap-sm">
		<div class="flex items-start justify-between gap-sm">
			<div>
				<h2 class="font-interface text-section-tab font-bold text-ink">{kind.label}</h2>
				<p class="text-label text-ink-faded">{kind.blurb}</p>
			</div>
			{#if selecting && !desk && !selection?.active && page.rows.length > 0}
				<SelectionHeaderButton label="Select" onclick={() => selection?.enter()} />
			{/if}
		</div>

		{#if onmergeany && (kind.groups === 'messy_tag' || kind.groups === 'location') && page.rowsStatus !== 'loading' && page.rowsStatus !== 'error'}
			<!-- Also with no group open: any two may still be merged. -->
			<div><Chip onclick={onmergeany}>Merge any…</Chip></div>
		{/if}

		{#if !kind.built}
			<EmptyDrawer icon={Check}>
				<p class="text-label text-ink">Nothing to look at here yet.</p>
			</EmptyDrawer>
		{:else if page.rowsStatus === 'loading'}
			<DrawerSkeleton label="Loading {kind.label}" />
		{:else if page.rowsStatus === 'error'}
			<EmptyDrawer icon={Check}>
				<p class="text-label text-ink">Could not read this list. Try again in a moment.</p>
			</EmptyDrawer>
		{:else if (kind.groups ? page.groupRows : page.rows).length === 0}
			<EmptyDrawer icon={Check}>
				<p class="text-label text-ink">
					Nothing {page.scope ? 'in here' : ''} to fix: {kind.label.toLowerCase()} is clear.
				</p>
			</EmptyDrawer>
		{:else if kind.groups}
			{@render oneByOne(null, page.groupRows.length)}
			<DrawerList ariaLabel={kind.label}>
				{#each page.groupRows as group (group.id)}
					<GroupRow
						{group}
						href={href(group.id)}
						dismissLabel={kind.dismissLabel}
						selected={openId === group.id}
						ondismiss={() => ondismiss(group.id)}
						ondelete={ondeleteunused &&
						group.kind === 'messy_tag' &&
						group.reasons.includes('unused')
							? () => ondeleteunused(group.tags?.[0]?.tagId ?? group.id)
							: undefined}
					/>
				{/each}
			</DrawerList>
		{:else if kind.group === 'walk'}
			{@render oneByOne(null, page.rows.length)}
			{#each page.groups as group, i (group.id)}
				<SectionTab label={group.name} count={group.count} level={3} flush={i === 0}>
					{#snippet actions()}
						{#if group.walkable}
							{@render oneByOne(group.id, group.count)}
							{#if device.isTouch}
								<Chip href={resolveNavHref(walkHref(group.id))} ariaLabel="Walk {group.name}"
									>Walk</Chip
								>
							{/if}
						{/if}
						{@render selectAll(group.rows)}
					{/snippet}
				</SectionTab>
				<DrawerList ariaLabel={group.name}>
					{#each group.rows as row (row.itemId)}
						{@render rowOf(row)}
					{/each}
				</DrawerList>
			{/each}
		{:else}
			{@render oneByOne(null, page.rows.length)}
			<div class="flex justify-end">{@render selectAll(page.rows)}</div>
			<DrawerList ariaLabel={kind.label}>
				{#each page.rows as row (row.itemId)}
					{@render rowOf(row)}
				{/each}
			</DrawerList>
		{/if}
	</div>
{/if}
