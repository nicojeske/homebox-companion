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
	import { cleanupHref } from '$lib/cleanup/kinds';
	import { resolveNavHref } from '$lib/navigation/config';
	import type { CleanupPage } from '$lib/workflows/cleanup.svelte';
	import CleanupRow from './CleanupRow.svelte';
	import GroupRow from './GroupRow.svelte';

	interface Props {
		page: CleanupPage;
		/** The open row (fix pane). */
		openId?: string | null;
		ondismiss: (id: string) => void;
	}

	let { page, openId = null, ondismiss }: Props = $props();

	const kind = $derived(page.kind);
	const href = (itemId: string) =>
		resolveNavHref(cleanupHref(page.kindId ?? undefined, itemId, page.scope));
</script>

{#snippet rowOf(row: (typeof page.rows)[number])}
	<CleanupRow
		{row}
		href={href(row.itemId)}
		selected={openId === row.itemId}
		ondismiss={() => ondismiss(row.itemId)}
	/>
{/snippet}

{#if kind}
	<div class="flex flex-col gap-sm">
		<div>
			<h2 class="font-interface text-section-tab font-bold text-ink">{kind.label}</h2>
			<p class="text-label text-ink-faded">{kind.blurb}</p>
		</div>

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
			<DrawerList ariaLabel={kind.label}>
				{#each page.groupRows as group (group.id)}
					<GroupRow
						{group}
						href={href(group.id)}
						dismissLabel={kind.dismissLabel}
						selected={openId === group.id}
						ondismiss={() => ondismiss(group.id)}
					/>
				{/each}
			</DrawerList>
		{:else if kind.group === 'walk'}
			{#each page.groups as group, i (group.id)}
				<SectionTab label={group.name} count={group.count} level={3} flush={i === 0} />
				<DrawerList ariaLabel={group.name}>
					{#each group.rows as row (row.itemId)}
						{@render rowOf(row)}
					{/each}
				</DrawerList>
			{/each}
		{:else}
			<DrawerList ariaLabel={kind.label}>
				{#each page.rows as row (row.itemId)}
					{@render rowOf(row)}
				{/each}
			</DrawerList>
		{/if}
	</div>
{/if}
