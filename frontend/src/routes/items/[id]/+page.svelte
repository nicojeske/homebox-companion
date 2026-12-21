<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Package } from 'lucide-svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import Stamp from '$lib/components/Stamp.svelte';
	import ItemActions from '$lib/components/item-page/ItemActions.svelte';
	import ItemCard from '$lib/components/item-page/ItemCard.svelte';
	import ItemDetails from '$lib/components/item-page/ItemDetails.svelte';
	import FillFromPhotosLink from '$lib/components/item-page/FillFromPhotosLink.svelte';
	import ItemFoot from '$lib/components/item-page/ItemFoot.svelte';
	import ItemStatusCard from '$lib/components/item-page/ItemStatusCard.svelte';
	import DeleteSheet from '$lib/components/state-sheets/DeleteSheet.svelte';
	import GoneSheet from '$lib/components/state-sheets/GoneSheet.svelte';
	import LocationPickerSheet from '$lib/components/state-sheets/LocationPickerSheet.svelte';
	import LendSheet from '$lib/components/state-sheets/LendSheet.svelte';
	import ItemTagRow from '$lib/components/item-page/ItemTagRow.svelte';
	import { items as itemsApi } from '$lib/api/items';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { useFullWidth } from '$lib/stores/shell.svelte';
	import { tagStore } from '$lib/stores/tags.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { settingsService } from '$lib/workflows/settings.svelte';
	import { getConfig } from '$lib/api/settings';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { createLogger } from '$lib/utils/logger';
	import { stampFor } from '$lib/utils/itemState';
	import { resolveNavHref } from '$lib/navigation/config';
	import { afterDelete } from '$lib/navigation/returnTo';
	import { searchState } from '$lib/search/searchState.svelte';

	/**
	 * The item page, "Fix-it" (spec #40): the item card, then everything else. No edit mode:
	 * every field edits in place (state in `itemDetailWorkflow`). Phone: one column. Wide
	 * (from 1024px, DESIGN.md Cabinet panes): the card column left, the ruled form right.
	 */
	const log = createLogger({ prefix: 'ItemDetailPage' });

	const itemId = $derived(page.params.id);
	const item = $derived(itemDetailWorkflow.item);

	let homeboxUrl = $state<string | null>(null);
	let moveOpen = $state(false);
	let lendOpen = $state(false);
	let goneOpen = $state(false);
	let deleteOpen = $state(false);
	let deleting = $state(false);

	// Where the item page was opened from: a delete goes back there (Home when opened directly).
	let cameFrom: string | null = null;
	// Opened from Search: Back to Search steps back in history, so its query and scroll return.
	let fromSearch = $state(false);
	afterNavigate(({ from, to }) => {
		if (from?.url && from.url.pathname !== to?.url.pathname) {
			cameFrom = from.url.pathname + from.url.search;
			fromSearch = from.url.pathname === resolveNavHref('/search');
		}
	});

	async function deleteItem(): Promise<boolean> {
		const id = item?.id;
		if (!id || deleting) return false;
		deleting = true;
		try {
			if (!(await itemDetailWorkflow.deleteItemPermanently())) return false;
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			await goto(resolveNavHref(afterDelete(cameFrom, id)));
			return true;
		} finally {
			deleting = false;
		}
	}

	$effect(() => useFullWidth());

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

	// Scans reach this page through the app-wide scan router: outside an edit the scan rule
	// opens what was scanned; while the asset ID edit is open, `AssetIdInput` holds the scans.
	let destroyed = false;
	let ready = $state(false);

	// Keyed on `itemId`, not just mount: scanning another tag here navigates to the same route
	// with a new param, which SvelteKit handles by reusing this component.
	$effect(() => {
		const id = itemId;
		if (!ready || !id) return;
		// A sheet opened for the last item (Move, then a scan's Open) must not stay open for this one.
		moveOpen = lendOpen = goneOpen = deleteOpen = false;
		void itemDetailWorkflow.load(id);
	});

	onMount(async () => {
		await getInitPromise();
		if (!routeGuards.itemDetail()) return;
		if (!itemId || destroyed) return;

		ready = true;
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

	onDestroy(() => {
		destroyed = true;
		itemDetailWorkflow.reset();
	});
</script>

{#snippet cardStamp()}
	{#if stamp}<Stamp status={stamp.status} label={stamp.label} anchored />{/if}
{/snippet}

<div class="flex flex-col gap-lg pb-section pt-sm font-interface text-ink">
	<BackLink
		href={searchState.href}
		label="Back to Search"
		onclick={fromSearch ? () => history.back() : undefined}
	/>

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
			class="grid grid-cols-1 items-start gap-section lg:grid-cols-[minmax(380px,520px)_minmax(0,1fr)]"
		>
			<div class="flex flex-col gap-md">
				<ItemCard {item} photoUrl={cardPhotoUrl} stamp={stamp ? cardStamp : undefined} />
				<FillFromPhotosLink {item} />
				<ItemStatusCard state={item.state} onedit={() => (lendOpen = true)} />
				<ItemActions
					{item}
					onmove={() => (moveOpen = true)}
					onlend={() => (lendOpen = true)}
					ongone={() => (goneOpen = true)}
				/>
			</div>
			<div class="flex min-w-0 flex-col gap-section">
				<ItemDetails {item} />
				<ItemTagRow {item} />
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
			lentTo={item.state.loan?.lentTo ?? null}
			busy={itemDetailWorkflow.stateChanging}
			ongone={(input) => itemDetailWorkflow.markGone(input)}
		/>
		<DeleteSheet
			bind:open={deleteOpen}
			itemName={item.name}
			busy={deleting}
			onmarkgone={item.state.status === 'gone' ? undefined : () => (goneOpen = true)}
			ondelete={deleteItem}
		/>
	{/if}
</div>
