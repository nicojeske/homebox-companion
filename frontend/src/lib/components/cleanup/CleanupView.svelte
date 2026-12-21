<script lang="ts">
	/**
	 * The Cleanup page (spec #45): Home, a kind's list and the fix of a row, laid out as
	 * `CleanupPanes` says. State is `CleanupPage` (`lib/workflows/cleanup.svelte.ts`); this is its
	 * view and turns the route (`kind`, `subject`) into the screen. Dismiss lands here because what
	 * happens after it depends on the layout: the desk opens the next row, the phone returns to the
	 * list. A later kind plugs in by adding its list to `list` and its fix to `fix`.
	 */
	import { goto } from '$app/navigation';
	import { untrack } from 'svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import { cleanupHref } from '$lib/cleanup/kinds';
	import { oneAtATimeHref } from '$lib/cleanup/queue';
	import { walkHref, walkRooms } from '$lib/cleanup/rooms';
	import Chip from '$lib/components/Chip.svelte';
	import { CleanupSelection } from '$lib/cleanup/cleanupSelection.svelte';
	import { cleanupScreen } from '$lib/cleanup/layout';
	import { CLEANUP_KINDS, WALK_KINDS, countKey, type CleanupKindId } from '$lib/cleanup/kinds';
	import BulkActionSheets from '$lib/components/selection/BulkActionSheets.svelte';
	import DeskSelectionBar from '$lib/components/selection/DeskSelectionBar.svelte';
	import { useSelectionScreen } from '$lib/selection/selectionScreen.svelte';
	import { itemWriteSignal } from '$lib/services/itemWriteSignal.svelte';
	import { mergeRunner } from '$lib/services/mergeRunner.svelte';
	import { isTypingTarget } from '$lib/navigation/shortcuts';
	import { resolveNavHref } from '$lib/navigation/config';
	import { device } from '$lib/stores/device.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { errorMessage } from '$lib/utils/errorMessage';
	import type { CleanupPage } from '$lib/workflows/cleanup.svelte';
	import CleanupPanes from './CleanupPanes.svelte';
	import DismissedSection from './DismissedSection.svelte';
	import FixPane from './FixPane.svelte';
	import GroupFix from './GroupFix.svelte';
	import CompareView from './compare/CompareView.svelte';
	import LocationGroupFix from './LocationGroupFix.svelte';
	import TagGroupFix from './TagGroupFix.svelte';
	import { locationMergeFlow } from '$lib/workflows/locationMerge.svelte';
	import { tagMergeFlow } from '$lib/workflows/tagMerge.svelte';
	import KindDrawers from './KindDrawers.svelte';
	import KindList from './KindList.svelte';
	import ScopeChip from './ScopeChip.svelte';

	interface Props {
		page: CleanupPage;
		/** `/cleanup/<kind>` and `/cleanup/<kind>/<subject>`. */
		kind?: CleanupKindId;
		subject?: string;
	}

	let { page, kind, subject }: Props = $props();

	// ---- Selection (spec #45): the open list's ticks, the bars and the bulk actions ----
	// svelte-ignore state_referenced_locally -- the page is one object for the screen's life
	const selecting = new CleanupSelection(page);
	useSelectionScreen(selecting.selection, selecting.bulk.handle, () => selecting.dismissLabel);

	// A list of another kind (or scope) starts with nothing ticked.
	$effect(() => {
		void kind;
		void page.scope;
		untrack(() => selecting.selection.leave());
	});

	// Every item write (a run, a print, an Undo) reads the numbers and the list again.
	let seenWrites = itemWriteSignal.version;
	$effect(() => {
		const version = itemWriteSignal.version;
		if (version === seenWrites) return;
		seenWrites = version;
		untrack(() => void page.reload());
	});

	// A merge's Done: the group it merged is gone, so the open fix has nothing to show (the phone
	// would stay on a blank screen): back to the list.
	let mergeWasOpen = mergeRunner.open;
	$effect(() => {
		const open = mergeRunner.open;
		if (open === mergeWasOpen) return;
		mergeWasOpen = open;
		if (open) return;
		untrack(
			() =>
				void page.reload().then(() => {
					if (subject && page.kind?.groups && !page.groupRows.some((g) => g.id === subject)) {
						go(listHref);
					}
				})
		);
	});

	const walkable = $derived(
		walkRooms(
			page.overview?.rooms ?? {},
			WALK_KINDS.flatMap((k) => (countKey(k) ? [countKey(k) as string] : []))
		)
	);
	const screen = $derived(cleanupScreen({ kind, subject }));
	const homeHref = $derived(cleanupHref(undefined, undefined, page.scope));
	const listHref = $derived(cleanupHref(kind, undefined, page.scope));
	const openRow = $derived(page.rows.find((r) => r.itemId === subject));
	const openGroup = $derived(page.groupRows.find((g) => g.id === subject));

	const headline = $derived(
		page.total === 0
			? 'Nothing to look at.'
			: `${page.total} ${page.total === 1 ? 'thing' : 'things'} to look at.`
	);

	function go(href: string): void {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved here
		void goto(resolveNavHref(href));
	}

	/** After a dismissal: the desk opens the next row, the phone returns to the list. */
	async function dismiss(id: string): Promise<void> {
		const group = page.groupRows.find((g) => g.id === id);
		const row = page.rows.find((r) => r.itemId === id);
		if (!group && !row) return;
		let next: string | null;
		try {
			next = group ? await page.dismissGroup(group) : await page.dismiss(row!);
		} catch (err) {
			showToast(`Could not dismiss: ${errorMessage(err, 'try again')}`, 'error');
			return;
		}
		if (id !== subject) return;
		go(device.isWide && next ? cleanupHref(kind, next, page.scope) : listHref);
	}

	/** After a keep: the group is gone; the desk opens the next group, the phone returns to the list. */
	async function kept(id: string): Promise<void> {
		const ids = page.groupRows.map((g) => g.id);
		const at = ids.indexOf(id);
		const next = ids[at + 1] ?? ids[at - 1] ?? null;
		await page.reload();
		if (id !== subject) return;
		go(device.isWide && next ? cleanupHref(kind, next, page.scope) : listHref);
	}

	/** An Unused tag's Delete from the list: one tap, refused if an item carries it since. */
	async function deleteUnused(tagId: string): Promise<void> {
		try {
			await page.deleteTag(tagId, { onlyIfUnused: true });
		} catch (err) {
			showToast(errorMessage(err, 'Could not delete the Tag'), 'error');
		}
	}

	function onkeydown(e: KeyboardEvent): void {
		if (e.key !== 'Escape' || !device.isWide || !subject || e.defaultPrevented) return;
		if (e.target instanceof HTMLElement && isTypingTarget(e.target)) return;
		if (document.querySelector('[aria-modal="true"]')) return;
		go(listHref);
	}
</script>

<svelte:window {onkeydown} />

{#snippet kinds()}
	<KindDrawers
		countOf={(id) => page.countOf(id)}
		scope={page.scope}
		activeId={kind ?? null}
		compact
	/>
{/snippet}

{#snippet scopeChip()}
	{#if page.scope}
		<div class="mb-sm">
			<ScopeChip path={page.scopePath} clearHref={cleanupHref(kind, subject, null)} />
		</div>
	{/if}
{/snippet}

{#snippet home({ withKinds }: { withKinds: boolean })}
	<div class="flex flex-col gap-sm">
		{@render scopeChip()}
		<p class="font-interface text-section-tab text-ink">
			<strong>{headline}</strong> Nothing here blocks anything.
		</p>
		{#if page.total > 0}
			<div>
				<Chip href={resolveNavHref(oneAtATimeHref({ in: page.scope }))}
					>Go through them one at a time</Chip
				>
			</div>
		{/if}
		{#if device.isTouch && walkable.length > 0}
			<div class="flex flex-wrap gap-sm" data-testid="walk-chips">
				{#each walkable as room (room.id)}
					<Chip href={resolveNavHref(walkHref(room.id))} ariaLabel="Walk {room.name}"
						>Walk {room.name} · {room.count}</Chip
					>
				{/each}
			</div>
		{/if}
		{#if withKinds}
			<div class="mt-sm">
				<KindDrawers countOf={(id) => page.countOf(id)} scope={page.scope} />
			</div>
		{/if}
		<DismissedSection {page} />
	</div>
{/snippet}

{#snippet list({ select }: { select: boolean })}
	{#if !device.isWide}
		<BackLink href={homeHref} label="Cleanup" />
	{/if}
	{@render scopeChip()}
	{#if select}
		<label class="mb-sm flex flex-col gap-xs font-interface text-label text-ink-faded">
			Kind
			<select
				class="min-h-touch rounded-control border border-card-edge bg-oak-raised px-md text-section-tab text-ink"
				value={kind ?? ''}
				onchange={(e) => go(cleanupHref(e.currentTarget.value || undefined, undefined, page.scope))}
			>
				<option value="">Cleanup home</option>
				{#each CLEANUP_KINDS as k (k.id)}
					<option value={k.id}
						>{k.label}{page.countOf(k.id) > 0 ? ` (${page.countOf(k.id)})` : ''}</option
					>
				{/each}
			</select>
		</label>
	{/if}
	{#if device.isWide && selecting.selection.count > 0}
		<div class="mb-sm">
			<DeskSelectionBar
				count={selecting.selection.count}
				onaction={selecting.bulk.handle}
				onclear={() => selecting.selection.clear()}
				dismissLabel={selecting.dismissLabel}
			/>
		</div>
	{/if}
	<KindList
		{page}
		openId={subject ?? null}
		ondismiss={(id) => void dismiss(id)}
		ondeleteunused={(tagId) => void deleteUnused(tagId)}
		onmergeany={() =>
			void (page.kind?.groups === 'location' ? locationMergeFlow : tagMergeFlow).start()}
		{selecting}
	/>
{/snippet}

{#snippet fix()}
	{#if subject}
		{#if !device.isWide}
			<BackLink href={listHref} label={page.kind?.label ?? 'Back'} />
		{/if}
		{#if page.kind?.groups}
			{#if openGroup && openGroup.kind === 'location'}
				<LocationGroupFix
					onrename={(id, name) => page.renameLocation(id, name)}
					ondelete={(id) => page.deleteLocation(id)}
					group={openGroup}
					dismissLabel={page.kind.dismissLabel}
					onclose={device.isWide ? () => go(listHref) : undefined}
					ondismiss={(group) => void dismiss(group.id)}
					onchanged={async () => {
						await page.reload();
						if (!page.groupRows.some((g) => g.id === subject)) go(listHref);
					}}
					onmerge={(ids) => void locationMergeFlow.start(ids)}
				/>
			{:else if openGroup && openGroup.kind === 'messy_tag'}
				<TagGroupFix
					group={openGroup}
					dismissLabel={page.kind.dismissLabel}
					onclose={device.isWide ? () => go(listHref) : undefined}
					ondismiss={(group) => void dismiss(group.id)}
					onrename={(tagId, name) => page.renameTag(tagId, name)}
					onmerge={(ids) => void tagMergeFlow.start(ids)}
					ondelete={async (tagId) => {
						await page.deleteTag(tagId);
						// Deleting the last Tag of a set leaves nothing to open.
						if (!page.groupRows.some((g) => g.id === subject)) go(listHref);
					}}
				/>
			{:else if openGroup}
				<GroupFix
					group={openGroup}
					dismissLabel={page.kind.dismissLabel}
					onclose={device.isWide ? () => go(listHref) : undefined}
					ondismiss={(group) => void dismiss(group.id)}
					onchanged={async () => {
						await page.reload();
						if (!page.groupRows.some((g) => g.id === subject)) go(listHref);
					}}
				>
					{#snippet body(group)}
						{#if group.kind === 'duplicate'}
							<CompareView
								ids={group.members.map((m) => m.itemId)}
								onchange={() => void page.reload()}
								onnotduplicates={() => void dismiss(group.id)}
								onkept={() => void kept(group.id)}
							/>
						{/if}
					{/snippet}
				</GroupFix>
			{/if}
		{:else}<FixPane
				itemId={subject}
				row={openRow}
				onclose={device.isWide ? () => go(listHref) : undefined}
				ondismiss={(row) => void dismiss(row.itemId)}
				ondeleted={() => {
					void page.reload();
					go(listHref);
				}}
				onchanged={() => void page.reload()}
			/>{/if}
	{/if}
{/snippet}

<CleanupPanes {screen} {kinds} {home} {list} {fix} />

<BulkActionSheets bulk={selecting.bulk} selection={selecting.selection} />
