<script lang="ts">
	/**
	 * One at a time (spec #45): one card per open problem of the chosen kinds. The card shows
	 * "k of n" with a progress bar and the kind, then the thing itself: an item (the item page's
	 * body, whose Needs a look block rings this problem with its fix as buttons and lists the
	 * item's other problems) or a group of a desk kind (`GroupFix`, so any group kind shows with
	 * its own body). A fix or dismissal moves on; Skip and Back step without changing anything.
	 * Chips at the top widen or narrow the queue. On the desk the queue is a list on the left.
	 * State is `OneAtATime` (`lib/workflows/oneAtATime.svelte.ts`).
	 */
	import { goto } from '$app/navigation';
	import { untrack } from 'svelte';
	import { Check } from 'lucide-svelte';
	import { NO_ROOM } from '$lib/api/cleanup';
	import BackLink from '$lib/components/BackLink.svelte';
	import Button from '$lib/components/Button.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import DrawerSkeleton from '$lib/components/DrawerSkeleton.svelte';
	import EmptyDrawer from '$lib/components/EmptyDrawer.svelte';
	import ItemView from '$lib/components/item-page/ItemView.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { groupTitle } from '$lib/cleanup/groups';
	import { CLEANUP_KINDS, cleanupHref, countKey, kindById } from '$lib/cleanup/kinds';
	import {
		oneAtATimeHref,
		queueableKinds,
		type QueueEntry,
		type QueueScope,
	} from '$lib/cleanup/queue';
	import { resolveNavHref } from '$lib/navigation/config';
	import { device } from '$lib/stores/device.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { errorMessage } from '$lib/utils/errorMessage';
	import type { CleanupPage } from '$lib/workflows/cleanup.svelte';
	import type { OneAtATime } from '$lib/workflows/oneAtATime.svelte';
	import GroupFix from './GroupFix.svelte';
	import CompareView from './compare/CompareView.svelte';
	import LocationGroupFix from './LocationGroupFix.svelte';
	import ScopeChip from './ScopeChip.svelte';
	import TagGroupFix from './TagGroupFix.svelte';
	import { locationMergeFlow } from '$lib/workflows/locationMerge.svelte';
	import { tagMergeFlow } from '$lib/workflows/tagMerge.svelte';

	interface Props {
		page: CleanupPage;
		queue: OneAtATime;
		/** What the URL asks for; the queue restarts when it changes. */
		scope: QueueScope;
	}

	let { page, queue, scope }: Props = $props();

	const scopeKey = $derived(JSON.stringify(scope));
	$effect(() => {
		void scopeKey;
		untrack(() => void queue.start(scope));
	});

	const current = $derived(queue.current);
	const listHref = $derived(
		cleanupHref(scope.kinds.length === 1 ? scope.kinds[0] : undefined, undefined, scope.in)
	);
	const percent = $derived(queue.total === 0 ? 0 : Math.round((queue.pos / queue.total) * 100));

	function go(href: string, replace = false): void {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved here
		void goto(resolveNavHref(href), { replaceState: replace });
	}

	function toggleKind(id: (typeof scope.kinds)[number]): void {
		const kinds = scope.kinds.includes(id)
			? scope.kinds.filter((k) => k !== id)
			: queueableKinds().filter((k) => k === id || scope.kinds.includes(k));
		if (kinds.length === 0) return;
		go(oneAtATimeHref({ ...scope, kinds }), true);
	}

	/** Rooms with something to look at in the chosen kinds. */
	const rooms = $derived.by(() => {
		const found: Record<string, string> = {};
		for (const id of scope.kinds) {
			const kind = kindById(id);
			const key = kind && countKey(kind);
			for (const r of (key && page.overview?.rooms[key]) || []) {
				if (r.id !== NO_ROOM) found[r.id] = r.name;
			}
		}
		return Object.entries(found).sort((a, b) => a[1].localeCompare(b[1]));
	});

	function title(entry: QueueEntry): string {
		return entry.group ? groupTitle(entry.group) : (entry.row?.name ?? '');
	}

	/** After a keep: the group's others are deleted, the queue moves on. */
	async function keptGroup(): Promise<void> {
		await page.reload();
		await queue.advance();
	}

	async function dismiss(entry: QueueEntry): Promise<void> {
		try {
			if (entry.group) await page.dismissGroup(entry.group);
			else if (entry.row) await page.dismiss(entry.row);
		} catch (err) {
			showToast(`Could not dismiss: ${errorMessage(err, 'try again')}`, 'error');
			return;
		}
		await queue.advance();
	}
</script>

{#snippet chips()}
	<div
		class="mb-sm flex items-center gap-sm overflow-x-auto pb-xs [&>*]:shrink-0"
		data-testid="oaat-chips"
	>
		{#if scope.in}
			<ScopeChip path={page.scopePath} clearHref={oneAtATimeHref({ ...scope, in: null })} />
		{/if}
		<label class="sr-only" for="oaat-room">Room</label>
		<select
			id="oaat-room"
			class="min-h-touch rounded-control border border-card-edge bg-oak-raised px-md text-section-tab text-ink"
			value={scope.room ?? ''}
			onchange={(e) => go(oneAtATimeHref({ ...scope, room: e.currentTarget.value || null }), true)}
		>
			<option value="">All rooms</option>
			{#each rooms as [id, name] (id)}
				<option value={id}>{name}</option>
			{/each}
			{#if scope.room && !rooms.some(([id]) => id === scope.room)}
				<option value={scope.room}>This room</option>
			{/if}
		</select>
		{#each CLEANUP_KINDS.filter((k) => queueableKinds().includes(k.id)) as k (k.id)}
			<Chip selected={scope.kinds.includes(k.id)} onclick={() => toggleKind(k.id)}>
				{k.label}
			</Chip>
		{/each}
	</div>
{/snippet}

{#snippet queueList()}
	<DrawerList ariaLabel="The queue">
		{#each queue.entries as entry, i (entry.key)}
			{@const state = queue.stateOf(entry)}
			<DrawerEntry
				name={title(entry)}
				sub={`${kindById(entry.kind)?.label ?? ''}${state === 'skipped' ? ' · skipped' : state === 'gone' ? ' · fixed' : ''}`}
				photo={entry.row ? thumbnailUrl(entry.row.itemId, entry.row.imageId) : null}
				struck={state === 'gone'}
				selected={state === 'current'}
				onclick={() => void queue.goTo(i)}
			/>
		{/each}
	</DrawerList>
{/snippet}

{#snippet card(entry: QueueEntry)}
	<div class="flex flex-col gap-md" data-testid="oaat-card">
		<div class="flex items-center gap-md">
			<span class="font-record text-call-number text-ink">{queue.number} of {queue.total}</span>
			<span
				class="rounded-control border border-card-edge bg-oak-raised px-sm font-interface text-label font-bold text-ink-faded"
				>{kindById(entry.kind)?.label}</span
			>
			<span class="flex-1"></span>
			<Button variant="text" size="sm" onclick={() => void queue.back()}>Back</Button>
			<Button variant="line" size="sm" onclick={() => void queue.skip()}>Skip</Button>
		</div>
		{#key entry.key}
			{#if entry.group && entry.group.kind === 'location'}
				<LocationGroupFix
					onrename={(id, name) => page.renameLocation(id, name)}
					ondelete={(id) => page.deleteLocation(id)}
					group={entry.group}
					dismissLabel={kindById(entry.kind)?.dismissLabel ?? 'Dismiss'}
					ondismiss={() => void dismiss(entry)}
					onchanged={async () => {
						await page.reload();
						await queue.afterChange();
					}}
					onmerge={(ids) => void locationMergeFlow.start(ids)}
				/>
			{:else if entry.group && entry.group.kind === 'messy_tag'}
				<TagGroupFix
					group={entry.group}
					dismissLabel={kindById(entry.kind)?.dismissLabel ?? 'Dismiss'}
					ondismiss={() => void dismiss(entry)}
					onrename={(tagId, name) => page.renameTag(tagId, name)}
					onmerge={(ids) => void tagMergeFlow.start(ids)}
					ondelete={async (tagId) => {
						await page.deleteTag(tagId);
						await queue.afterChange();
					}}
				/>
			{:else if entry.group}
				<GroupFix
					group={entry.group}
					dismissLabel={kindById(entry.kind)?.dismissLabel ?? 'Dismiss'}
					ondismiss={() => void dismiss(entry)}
					onchanged={() => queue.afterChange()}
				>
					{#snippet body(group)}
						{#if group.kind === 'duplicate'}
							<CompareView
								ids={group.members.map((m) => m.itemId)}
								onchange={() => void page.reload()}
								onnotduplicates={() => void dismiss(entry)}
								onkept={() => void keptGroup()}
							/>
						{/if}
					{/snippet}
				</GroupFix>
			{:else if entry.itemId}
				<ItemView
					itemId={entry.itemId}
					layout="pane"
					highlight={entry.row?.kind}
					ondismissproblem={() => void dismiss(entry)}
					onchanged={() => void queue.afterChange()}
					ondeleted={() => queue.advance()}
				/>
			{/if}
		{/key}
	</div>
{/snippet}

{#snippet end()}
	<div class="flex flex-col gap-md" data-testid="oaat-end">
		<p class="font-interface text-section-tab font-bold text-ink">
			All done <Check class="inline" size={18} aria-hidden="true" />
		</p>
		{#if queue.skipped > 0}
			<p class="text-label text-ink-faded">{queue.skipped} skipped</p>
		{/if}
		<div class="flex gap-sm">
			<Button onclick={() => go(listHref)}>Show everything</Button>
			{#if queue.total > 0}
				<Button variant="text" onclick={() => void queue.back()}>Back</Button>
			{/if}
		</div>
	</div>
{/snippet}

{#snippet body()}
	{#if queue.status === 'loading' || queue.status === 'idle'}
		<DrawerSkeleton label="Building the queue" />
	{:else if queue.status === 'error'}
		<EmptyDrawer icon={Check}>
			<p class="text-label text-ink">Could not read the lists. Try again in a moment.</p>
		</EmptyDrawer>
	{:else if queue.total === 0}
		<EmptyDrawer icon={Check}>
			<p class="text-label text-ink">Nothing to go through here.</p>
		</EmptyDrawer>
	{:else if current}
		{@render card(current)}
	{:else}
		{@render end()}
	{/if}
{/snippet}

<BackLink href={listHref} label="Back to the list" />
{@render chips()}
{#if queue.total > 0 && queue.status === 'ready'}
	<div
		class="mb-md h-xs overflow-hidden rounded-control bg-oak-raised"
		role="progressbar"
		aria-valuemin={0}
		aria-valuemax={queue.total}
		aria-valuenow={queue.pos}
		aria-label="Progress"
	>
		<div class="h-full bg-brass-ink" style:width="{percent}%"></div>
	</div>
{/if}
{#if device.isWide && queue.total > 0}
	<div class="grid grid-cols-cleanup-two gap-lg">
		<div>{@render queueList()}</div>
		<div>{@render body()}</div>
	</div>
{:else}
	{@render body()}
{/if}
