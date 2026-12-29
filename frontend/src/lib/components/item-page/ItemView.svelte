<script module lang="ts">
	/** Cards on show: the workflow is shared, so only the last one to go resets it. */
	let shown = 0;
</script>

<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { Package } from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import Stamp from '$lib/components/Stamp.svelte';
	import DeleteSheet from '$lib/components/state-sheets/DeleteSheet.svelte';
	import GoneSheet from '$lib/components/state-sheets/GoneSheet.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import LendSheet from '$lib/components/state-sheets/LendSheet.svelte';
	import NeedsALook from '$lib/components/cleanup/NeedsALook.svelte';
	import { items as itemsApi, type ItemProblem } from '$lib/api/items';
	import { getConfig } from '$lib/api/settings';
	import { itemWriteSignal } from '$lib/services/itemWriteSignal.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { tagStore } from '$lib/stores/tags.svelte';
	import type { ItemDetail } from '$lib/types';
	import { stampFor } from '$lib/utils/itemState';
	import { createLogger } from '$lib/utils/logger';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { settingsService } from '$lib/workflows/settings.svelte';
	import FillFromPhotosLink from './FillFromPhotosLink.svelte';
	import ItemActions from './ItemActions.svelte';
	import ItemCard from './ItemCard.svelte';
	import ItemContents from './ItemContents.svelte';
	import ItemDetails from './ItemDetails.svelte';
	import ItemFoot from './ItemFoot.svelte';
	import ItemStatusCard from './ItemStatusCard.svelte';
	import ItemTagRow from './ItemTagRow.svelte';

	/**
	 * The item page's content, "Fix-it" (spec #40): the item card, then everything else. No edit
	 * mode: every field edits in place (state in `itemDetailWorkflow`). Used by the item page
	 * (`/items/[id]`) and by the desktop detail pane of Search (spec #41, Desktop panes).
	 *
	 * `layout`: `page` is one column on the phone and, from 1024px (DESIGN.md, Cabinet panes), the
	 * card column left with the ruled form right; `pane` is one column at every width.
	 * The Needs a look block sits under the slip (it is hidden when there is nothing to fix).
	 * The caller checks the route guard first; this loads the item and keeps it loaded.
	 */
	interface Props {
		itemId: string;
		layout?: 'page' | 'pane';
		/** The item was deleted here: leave it (the page navigates away, the pane closes). */
		ondeleted: () => void | Promise<void>;
		/** The item changed here (an edit, a state change, a photo): the list beside it reruns. */
		onchanged?: (item: ItemDetail) => void;
		/** Cleanup's open row: its problem is ringed in the Needs a look block. */
		highlight?: ItemProblem;
		/** Dismiss the highlighted problem for the host (Cleanup then opens the next row). */
		ondismissproblem?: () => void;
	}

	let {
		itemId,
		layout = 'page',
		ondeleted,
		onchanged,
		highlight,
		ondismissproblem,
	}: Props = $props();

	const log = createLogger({ prefix: 'ItemView' });

	const item = $derived(itemDetailWorkflow.item);

	let homeboxUrl = $state<string | null>(null);
	let notTaggedDismissed = $state(false);
	let moveOpen = $state(false);
	let lendOpen = $state(false);
	let goneOpen = $state(false);
	let deleteOpen = $state(false);
	let deleting = $state(false);

	async function deleteItem(): Promise<boolean> {
		if (!item || deleting) return false;
		deleting = true;
		try {
			if (!(await itemDetailWorkflow.deleteItemPermanently())) return false;
			await ondeleted();
			return true;
		} finally {
			deleting = false;
		}
	}

	/** The card's status stamp (Gone, Lent, Due today, Overdue · n days); none at home. */
	const stamp = $derived(item ? stampFor(item.state) : null);

	// The card photo (DESIGN.md, Item photos): the primary photo; the stand-in tile while it
	// loads, when there is none or when it fails.
	const cardPhotoId = $derived(
		item
			? (item.attachments.find((a) => a.primary)?.id ??
					item.thumbnailId ??
					item.attachments.find((a) => a.type === 'photo')?.id ??
					null)
			: null
	);
	const cardItemId = $derived(item?.id ?? null);
	let cardPhotoUrl = $state<string | null>(null);

	$effect(() => {
		const id = cardItemId;
		const photoId = cardPhotoId;
		cardPhotoUrl = null;
		if (!id || !photoId) return;
		const controller = new AbortController();
		let revoke: (() => void) | null = null;
		itemsApi
			.getThumbnail(id, photoId, { signal: controller.signal, width: 256 })
			.then((res) => {
				if (controller.signal.aborted) return res.revoke();
				revoke = res.revoke;
				cardPhotoUrl = res.url;
			})
			.catch((err) => log.debug('Card photo did not load (stand-in tile stays):', err));
		return () => {
			controller.abort();
			revoke?.();
		};
	});

	// Keyed on `itemId`, not just mount: scanning another tag on the item page navigates to the
	// same route with a new param, and the detail pane opens one result after another.
	$effect(() => {
		const id = itemId;
		// A sheet opened for the last item (Move, then a scan's Open) must not stay open for this one.
		moveOpen = lendOpen = goneOpen = deleteOpen = false;
		void itemDetailWorkflow.load(id);
	});

	// Every new copy of the same item after the first is a change made here (the workflow
	// reloads the item after each write): tell the caller.
	let seen: ItemDetail | null = null;
	$effect(() => {
		const current = itemDetailWorkflow.item;
		if (current && seen && current !== seen && current.id === seen.id && current.id === itemId) {
			// The caller's reaction (rerun a search) is not this effect's input.
			untrack(() => onchanged?.(current));
		}
		seen = current;
	});

	// A bulk run or Undo wrote items elsewhere: read this one again (not on the first look).
	let writesSeen = itemWriteSignal.version;
	$effect(() => {
		const version = itemWriteSignal.version;
		untrack(() => {
			if (version === writesSeen) return;
			writesSeen = version;
			void itemDetailWorkflow.reloadOpenItem();
		});
	});

	onMount(async () => {
		if (printerSettings.printingAvailable) void printerSettings.load();

		await Promise.all([
			locationStore.flatList.length > 0 ? Promise.resolve() : locationNavigator.loadTree(),
			tagStore.fetchTags(),
		]);

		if (settingsService.config) {
			homeboxUrl = settingsService.config.homebox_url;
		} else {
			try {
				homeboxUrl = (await getConfig()).homebox_url;
			} catch (err) {
				log.debug('Failed to load config (Homebox deep link disabled):', err);
			}
		}
	});

	// A card swapped by key (One at a time, the Room walk) is destroyed while the next one has
	// started: resetting then would null the item under children still being torn down, or wipe
	// the next card's load. Reset once the swap is over, and only if no card is left.
	shown += 1;
	onDestroy(() => {
		shown -= 1;
		queueMicrotask(() => {
			if (shown === 0) itemDetailWorkflow.reset();
		});
	});
</script>

{#snippet cardStamp()}
	{#if stamp}<Stamp status={stamp.status} label={stamp.label} anchored />{/if}
{/snippet}

{#if itemDetailWorkflow.isLoading}
	<div class="space-y-md">
		<Skeleton height="2rem" width="60%" />
		<Skeleton height="1.25rem" width="40%" />
		<Skeleton height="12rem" />
	</div>
{:else if itemDetailWorkflow.error}
	<div class="flex flex-col items-center gap-md px-lg py-isolate text-center text-ink-faded">
		<Package size={32} />
		<p>{itemDetailWorkflow.error}</p>
	</div>
{:else if item}
	<div
		class="grid grid-cols-1 items-start gap-section {layout === 'page'
			? 'lg:grid-cols-[minmax(380px,520px)_minmax(0,1fr)]'
			: ''}"
	>
		<div class="flex flex-col gap-md">
			<ItemCard {item} photoUrl={cardPhotoUrl} stamp={stamp ? cardStamp : undefined} />
			<FillFromPhotosLink {item} />
			<ItemStatusCard state={item.state} onedit={() => (lendOpen = true)} />
			<NeedsALook
				{item}
				{highlight}
				ondismiss={ondismissproblem}
				onchange={() => onchanged?.(item)}
				onitemdeleted={() => void ondeleted()}
				ondismissedchange={(dismissed) => (notTaggedDismissed = dismissed.includes('not_tagged'))}
			/>
			<ItemActions
				{item}
				onmove={() => (moveOpen = true)}
				onlend={() => (lendOpen = true)}
				ongone={() => (goneOpen = true)}
			/>
		</div>
		<div class="flex min-w-0 flex-col gap-section">
			<ItemDetails {item} oneColumn={layout === 'pane'} />
			<ItemTagRow {item} printWhenUntagged={notTaggedDismissed} />
			<ItemContents itemId={item.id} />
			<ItemFoot {item} {homeboxUrl} ondelete={() => (deleteOpen = true)} />
		</div>
	</div>
	<LocationPickerSheet
		bind:open={moveOpen}
		itemName={item.name}
		currentId={item.parent?.isLocation ? item.parent.id : null}
		herePickable={item.state.status !== 'home'}
		busy={itemDetailWorkflow.stateChanging}
		onpick={(locationId) => itemDetailWorkflow.move(locationId)}
	/>
	<LendSheet
		bind:open={lendOpen}
		itemName={item.name}
		loan={item.state.loan}
		gone={item.state.status === 'gone'}
		busy={itemDetailWorkflow.stateChanging}
		onlend={(input) => itemDetailWorkflow.lend(input)}
	/>
	<GoneSheet
		bind:open={goneOpen}
		itemName={item.name}
		ids={[item.id]}
		lentTo={item.state.loan?.lentTo ?? null}
		busy={itemDetailWorkflow.stateChanging}
		ongone={(input) => itemDetailWorkflow.markGone(input)}
	/>
	<DeleteSheet
		bind:open={deleteOpen}
		itemName={item.name}
		itemId={item.id}
		busy={deleting}
		onmarkgone={item.state.status === 'gone' ? undefined : () => (goneOpen = true)}
		ondelete={deleteItem}
	/>
{/if}
