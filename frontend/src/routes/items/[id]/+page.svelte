<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/state';
	import { Package } from 'lucide-svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import Stamp from '$lib/components/Stamp.svelte';
	import ItemActions from '$lib/components/item-page/ItemActions.svelte';
	import ItemCard from '$lib/components/item-page/ItemCard.svelte';
	import ItemDetails from '$lib/components/item-page/ItemDetails.svelte';
	import ItemFoot from '$lib/components/item-page/ItemFoot.svelte';
	import ItemPhotos from '$lib/components/item-page/ItemPhotos.svelte';
	import ItemStatusCard from '$lib/components/item-page/ItemStatusCard.svelte';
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

	/**
	 * The item page, "Fix-it" (spec #40): the item card, then everything else. No edit mode:
	 * every field edits in place (state in `itemDetailWorkflow`). Phone: one column. Wide
	 * (from 1024px, DESIGN.md Cabinet panes): the card column left, the ruled form right.
	 */
	const log = createLogger({ prefix: 'ItemDetailPage' });

	const itemId = $derived(page.params.id);
	const item = $derived(itemDetailWorkflow.item);

	let homeboxUrl = $state<string | null>(null);
	let photos = $state<ItemPhotos | null>(null);

	$effect(() => useFullWidth());

	/** The card's status stamp (Lent, Due today, Overdue · n days); none at home. */
	const stamp = $derived(item ? stampFor(item.state) : null);

	// The card photo (DESIGN.md, Item photos): the primary photo; the stand-in tile while it
	// loads, when there is none or when it fails.
	const cardPhotoId = $derived(
		item ? (item.attachments.find((a) => a.primary)?.id ?? item.thumbnailId) : null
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

	/** The card photo opens the viewer; with no photo it takes you to the Photos section. */
	function openPhotos(): void {
		if (item && item.attachments.length > 0) photos?.openViewer(cardPhotoId);
		else photos?.reveal();
	}

	// Scans reach this page through the app-wide scan router: outside an edit the scan rule
	// opens what was scanned; while the asset ID edit is open, `AssetIdInput` holds the scans.
	let destroyed = false;
	let ready = $state(false);

	// Keyed on `itemId`, not just mount: scanning another tag here navigates to the same route
	// with a new param, which SvelteKit handles by reusing this component.
	$effect(() => {
		const id = itemId;
		if (!ready || !id) return;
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
	<BackLink href="/browse" label="Back to Browse" />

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
				<ItemCard
					{item}
					photoUrl={cardPhotoUrl}
					onphoto={openPhotos}
					stamp={stamp ? cardStamp : undefined}
				/>
				<ItemStatusCard state={item.state} />
				<ItemActions {item} />
			</div>
			<div class="flex min-w-0 flex-col gap-section">
				<ItemDetails {item} />
				<ItemTagRow {item} />
				<ItemPhotos bind:this={photos} {item} />
				<ItemFoot {item} {homeboxUrl} />
			</div>
		</div>
	{/if}
</div>
