<script lang="ts">
	/**
	 * Room walk (spec #45, touch devices): one Room's walk problems while the scan router sends
	 * every scan here. The item that is up (a scan or a tap) opens as the item page's body, whose
	 * Needs a look block holds its fixes; a spare tag tags it and a location moves it out of a
	 * catch-all. The task strip and the brass frame come from the layout while the task is
	 * registered. State is `RoomWalk` (`lib/workflows/roomWalk.svelte.ts`).
	 */
	import { goto } from '$app/navigation';
	import { onMount, untrack } from 'svelte';
	import { Check } from 'lucide-svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import Button from '$lib/components/Button.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import DrawerSkeleton from '$lib/components/DrawerSkeleton.svelte';
	import EmptyDrawer from '$lib/components/EmptyDrawer.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import ItemView from '$lib/components/item-page/ItemView.svelte';
	import { thumbnailUrl } from '$lib/components/items/thumbnails.svelte';
	import { WALK_KINDS } from '$lib/cleanup/kinds';
	import { oneAtATimeHref } from '$lib/cleanup/queue';
	import { resolveNavHref } from '$lib/navigation/config';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import { itemWriteSignal } from '$lib/services/itemWriteSignal.svelte';
	import type { RoomWalk } from '$lib/workflows/roomWalk.svelte';

	interface Props {
		walk: RoomWalk;
		roomId: string;
	}

	let { walk, roomId }: Props = $props();

	const CLEANUP = '/cleanup';

	$effect(() => {
		const id = roomId;
		untrack(() => void walk.start(id));
	});

	// Never register after the page closed: a task left registered swallows every later scan.
	onMount(() =>
		scanRouter.registerTask({
			// A getter: the Room's name arrives after the task is registered.
			get label() {
				return `Walking ${walk.name || 'a room'}`;
			},
			handles: ['asset', 'location', 'entity', 'barcode', 'unknown'],
			onCode: (code, raw) => walk.handleCode(code, raw),
			done: () => {
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
				void goto(resolveNavHref(CLEANUP));
			},
		})
	);

	// Every item write (a fix, a print, an Undo) reads the lists and the open item again.
	let seenWrites = itemWriteSignal.version;
	$effect(() => {
		const version = itemWriteSignal.version;
		if (version === seenWrites) return;
		seenWrites = version;
		untrack(() => void walk.reload());
	});

	// A derived string, not `walk.up.itemId` in the markup: ItemView loads in an effect that reads its
	// `itemId`, and a prop bound to `walk.up` re-runs it for every new `up` object a reload makes
	// (load, change, reload, load...: the loop of the live review).
	const upId = $derived(walk.up?.itemId ?? null);

	const oneAtATime = $derived(oneAtATimeHref({ kinds: WALK_KINDS.map((k) => k.id), room: roomId }));
</script>

<BackLink href={CLEANUP} label="Cleanup" />
<div class="mb-sm flex flex-wrap items-center gap-sm">
	<h2 class="font-interface text-section-tab font-bold text-ink">Walking {walk.name}</h2>
	<Chip href={resolveNavHref(oneAtATime)}>{walk.name} one at a time</Chip>
</div>

{#if walk.up && upId}
	<div class="mb-md flex flex-col gap-sm" data-testid="walk-up">
		{#if walk.nothingToFix}
			<p class="font-interface text-section-tab font-bold text-ink" data-testid="walk-clear">
				{walk.up.name}: Nothing to fix <Check class="inline" size={18} aria-hidden="true" />
			</p>
		{:else if walk.up.problems?.includes('not_tagged')}
			<p class="text-label text-ink-faded" data-testid="walk-spare-hint">
				Print a tag below, or scan a spare tag now.
			</p>
		{/if}
		{#if walk.inUse}
			{@const inUse = walk.inUse}
			<p class="text-label text-late-red" role="alert" data-testid="walk-in-use">
				{inUse.assetId} is already on <span class="font-semibold">{inUse.holder.name}</span>
				<span class="mt-xs flex flex-wrap gap-sm">
					<Button
						variant="line"
						size="sm"
						onclick={() =>
							// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
							void goto(resolveNavHref(`/items/${encodeURIComponent(inUse.holder.id)}`))}
						>Open that item</Button
					>
					<Button variant="line" size="sm" onclick={() => void walk.moveTagHere()}
						>Move tag here</Button
					>
				</span>
			</p>
		{/if}
		{#key upId}
			<ItemView
				itemId={upId}
				layout="pane"
				onchanged={() => void walk.reload()}
				ondeleted={() => {
					walk.up = null;
					void walk.reload();
				}}
			/>
		{/key}
	</div>
{/if}

{#if walk.status === 'loading' || walk.status === 'idle'}
	<DrawerSkeleton label="Loading the room" />
{:else if walk.status === 'error'}
	<EmptyDrawer icon={Check}>
		<p class="text-label text-ink">Could not read this room. Try again in a moment.</p>
	</EmptyDrawer>
{:else if walk.total === 0}
	<EmptyDrawer icon={Check}>
		<p class="text-label text-ink">Nothing to fix in {walk.name}.</p>
	</EmptyDrawer>
{:else}
	{#each walk.sections as section, i (section.kind.id)}
		<SectionTab label={section.kind.label} count={section.rows.length} level={3} flush={i === 0} />
		<DrawerList ariaLabel={section.kind.label}>
			{#each section.rows as row (row.itemId)}
				<DrawerEntry
					name={row.name}
					sub={row.path.join(' › ')}
					subFromLeft
					callNumber={row.assetId || null}
					photo={thumbnailUrl(row.itemId, row.imageId)}
					selected={walk.up?.itemId === row.itemId}
					onclick={() => void walk.pick(row.itemId, row.name)}
				/>
			{/each}
		</DrawerList>
	{/each}
{/if}
