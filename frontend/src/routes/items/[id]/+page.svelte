<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		ExternalLink,
		MapPin,
		Package,
		Pencil,
		Printer,
		Tag as TagIcon,
		Trash2,
	} from 'lucide-svelte';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import Button from '$lib/components/Button.svelte';
	import Card from '$lib/components/Card.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Loader from '$lib/components/Loader.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import AttachmentGallery from '$lib/components/AttachmentGallery.svelte';
	import BleScannerChip from '$lib/components/BleScannerChip.svelte';
	import ItemPhoto from '$lib/components/ItemPhoto.svelte';
	import { items as itemsApi } from '$lib/api/items';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import {
		ItemCoreFields,
		ItemExtendedFields,
		ItemCustomFields,
		TagSelector,
		LocationSelector,
		AssetIdInput,
	} from '$lib/components/form';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import { draftFromItem, type ItemDraft } from '$lib/utils/itemDiff';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { tagStore } from '$lib/stores/tags.svelte';
	import { printerSettings } from '$lib/workflows/printerSettings.svelte';
	import { settingsService } from '$lib/workflows/settings.svelte';
	import { getConfig } from '$lib/api/settings';
	import { bleScanner } from '$lib/services/bleScanner.svelte';
	import { scanToOpen } from '$lib/services/scanToOpen.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { createLogger } from '$lib/utils/logger';

	const log = createLogger({ prefix: 'ItemDetailPage' });

	const itemId = $derived(page.params.id);

	let draft = $state<ItemDraft | null>(null);
	let showExtendedFields = $state(false);
	let showCustomFields = $state(false);
	let showMoveModal = $state(false);
	let moveLocationId = $state('');
	let showDeleteConfirm = $state(false);
	let deleting = $state(false);

	let homeboxUrl = $state<string | null>(null);

	const item = $derived(itemDetailWorkflow.item);
	const isEditing = $derived(itemDetailWorkflow.mode === 'edit');

	// The card photo beside the name (DESIGN.md, Item photos): the primary photo, 96px; the
	// stand-in tile while it loads, when there is none or when it fails.
	const cardPhotoId = $derived(
		item ? (item.attachments.find((a) => a.primary)?.id ?? item.thumbnailId) : null
	);
	const cardItemId = $derived(item?.id ?? null);
	let cardPhotoUrl = $state<string | null>(null);
	let photosSection = $state<HTMLElement | null>(null);
	let gallery = $state<AttachmentGallery | null>(null);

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

	/**
	 * The card photo opens the gallery's viewer on the primary photo. With no photo, the stand-in
	 * tile takes you to the Photos section instead (where photos are added).
	 */
	function openGallery(): void {
		if (item && item.attachments.length > 0) {
			gallery?.openViewer(cardPhotoId);
			return;
		}
		photosSection?.scrollIntoView({ behavior: 'smooth', block: 'center' });
		photosSection?.focus({ preventScroll: true });
	}

	// ---------------------------------------------------------------------------
	// BLE scanner lifecycle - listens live while this page is mounted, so
	// scanning another item's tag jumps straight to it. Guarded on `isEditing`
	// rather than unsubscribed/resubscribed on mode change: `AssetIdInput` is
	// only mounted in the edit-mode branch below, so the two handlers are
	// never both live for the same scan - in edit mode the scan fills the
	// asset ID field exactly as before, in view mode it navigates.
	// ---------------------------------------------------------------------------

	let unsubscribeScan: (() => void) | null = null;
	let destroyed = false;
	let ready = $state(false);

	// Reactive on `itemId` (not just mount): scanning another tag while this
	// page is open navigates via goto() to the same route with a new param,
	// which SvelteKit handles by reusing this component instance rather than
	// remounting it - so the load has to be keyed off `itemId` itself to pick
	// up the new item.
	$effect(() => {
		const id = itemId;
		if (!ready || !id) return;
		void itemDetailWorkflow.load(id);
	});

	onMount(async () => {
		await getInitPromise();
		if (!routeGuards.itemDetail()) return;
		if (!itemId) return; // Route always supplies this; guard only satisfies the generic Page type
		if (destroyed) return;

		unsubscribeScan = bleScanner.onScan((text) => {
			if (isEditing) return;
			void scanToOpen.handle(text);
		});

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
				const config = await getConfig();
				homeboxUrl = config.homebox_url;
			} catch (err) {
				log.debug('Failed to load config (Homebox deep link disabled):', err);
			}
		}
	});

	onDestroy(() => {
		destroyed = true;
		unsubscribeScan?.();
		itemDetailWorkflow.reset();
	});

	function startEdit(): void {
		if (!item) return;
		draft = draftFromItem(item, itemDetailWorkflow.customFieldDefs);
		itemDetailWorkflow.startEdit();
	}

	function cancelEdit(): void {
		draft = null;
		itemDetailWorkflow.cancelEdit();
	}

	async function saveEdit(): Promise<void> {
		if (!draft) return;
		const ok = await itemDetailWorkflow.save(draft);
		if (ok) draft = null;
	}

	function toggleTag(tagId: string): void {
		if (!draft) return;
		const current = draft.tagIds;
		draft.tagIds = current.includes(tagId)
			? current.filter((id) => id !== tagId)
			: [...current, tagId];
	}

	// Whether the Asset ID field currently shows a refusal; blocks saving the field.
	let assetIdRefused = $state(false);

	function handleAssetIdChange(value: string | null): void {
		if (!draft) return;
		draft.assetId = value;
	}

	function openMoveModal(): void {
		moveLocationId = item?.parent?.isLocation ? item.parent.id : '';
		showMoveModal = true;
	}

	async function confirmMove(): Promise<void> {
		const targetId = moveLocationId || null;
		const targetName = targetId
			? locationStore.flatList.find((f) => f.location.id === targetId)?.location.name
			: undefined;
		showMoveModal = false;
		await itemDetailWorkflow.moveTo(targetId, targetName);
	}

	async function confirmDelete(): Promise<void> {
		deleting = true;
		try {
			const ok = await itemDetailWorkflow.deleteItemPermanently();
			if (ok) goto(resolve('/browse'));
		} finally {
			deleting = false;
			showDeleteConfirm = false;
		}
	}

	function uploadAttachment(file: File): Promise<boolean> {
		return itemDetailWorkflow.uploadAttachment(file);
	}

	function setPrimaryAttachment(attachmentId: string): Promise<boolean> {
		return itemDetailWorkflow.setPrimaryAttachment(attachmentId);
	}

	function deleteAttachment(attachmentId: string): Promise<boolean> {
		return itemDetailWorkflow.deleteAttachment(attachmentId);
	}

	function openInHomebox(): void {
		if (!homeboxUrl || !item) return;
		window.open(`${homeboxUrl}/item/${encodeURIComponent(item.id)}`, '_blank');
	}
</script>

<AppContainer>
	<div class="flex min-h-screen flex-col gap-lg pb-section pt-sm font-interface text-ink">
		<div class="flex items-center justify-between gap-md">
			<BackLink href="/browse" label="Back to Browse" />
			<BleScannerChip />
		</div>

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
			<Card>
				{#if item.path.length > 0}
					<p class="mb-xs truncate text-label text-ink-faded">
						{item.path.map((seg) => seg.name).join(' / ')}
					</p>
				{/if}

				{#if !isEditing}
					<!-- VIEW MODE -->
					<div class="space-y-lg">
						<div class="flex items-start justify-between gap-md">
							<div class="min-w-0">
								<h1 class="font-record text-card-name text-ink">{item.name}</h1>
								{#if item.description}
									<p class="mt-xs whitespace-pre-wrap text-label text-ink-faded">
										{item.description}
									</p>
								{/if}
							</div>
							<div class="flex shrink-0 items-start gap-sm">
								<ItemPhoto
									src={cardPhotoUrl}
									alt={item.name}
									size="card"
									onclick={openGallery}
									label={item.attachments.length > 0 ? 'Open photo gallery' : 'Go to photos'}
								/>
								<button
									type="button"
									class="btn-icon-touch shrink-0 border border-card-edge bg-oak-raised"
									onclick={startEdit}
									aria-label="Edit item"
								>
									<Pencil size={18} />
								</button>
							</div>
						</div>

						<div class="flex flex-wrap gap-lg text-label text-ink-faded">
							<span>Qty: {item.quantity}</span>
							{#if item.assetId}<span>Asset: {item.assetId}</span>{/if}
							{#if item.insured}<span class="font-bold text-ink">Insured</span>{/if}
							{#if item.archived}<span class="font-bold text-ink">Archived</span>{/if}
						</div>

						<button
							type="button"
							class="relative flex items-center gap-[6px] rounded-tag text-label text-ink-faded transition-colors hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
							onclick={openMoveModal}
						>
							<MapPin size={14} />
							{item.parent ? item.parent.name : 'No location'} · Move
						</button>

						{#if item.tags.length > 0}
							<div class="flex flex-wrap gap-sm">
								{#each item.tags as tag (tag.id)}
									<span
										class="inline-flex items-center gap-xs rounded-tag border border-card-edge bg-oak-raised px-sm py-hairline text-label text-ink-faded"
									>
										<TagIcon size={11} />
										{tag.name}
									</span>
								{/each}
							</div>
						{/if}

						{#if item.manufacturer || item.modelNumber || item.serialNumber || item.purchasePrice || item.purchaseFrom || item.notes}
							<div class="grid grid-cols-2 gap-md border-t border-ruled-line pt-lg text-label">
								{#if item.manufacturer}
									<div>
										<span class="text-label text-ink-faded">Manufacturer</span>
										<p>{item.manufacturer}</p>
									</div>
								{/if}
								{#if item.modelNumber}
									<div>
										<span class="text-label text-ink-faded">Model</span>
										<p>{item.modelNumber}</p>
									</div>
								{/if}
								{#if item.serialNumber}
									<div>
										<span class="text-label text-ink-faded">Serial</span>
										<p>{item.serialNumber}</p>
									</div>
								{/if}
								{#if item.purchasePrice !== null}
									<div>
										<span class="text-label text-ink-faded">Price</span>
										<p>{item.purchasePrice}</p>
									</div>
								{/if}
								{#if item.purchaseFrom}
									<div>
										<span class="text-label text-ink-faded">Purchased from</span>
										<p>{item.purchaseFrom}</p>
									</div>
								{/if}
								{#if item.notes}
									<div class="col-span-2">
										<span class="text-label text-ink-faded">Notes</span>
										<p class="whitespace-pre-wrap">{item.notes}</p>
									</div>
								{/if}
							</div>
						{/if}

						{#if item.fields.filter((f) => f.textValue).length > 0}
							<div class="grid grid-cols-2 gap-md border-t border-ruled-line pt-lg text-label">
								{#each item.fields.filter((f) => f.textValue) as field (field.name)}
									<div>
										<span class="text-label text-ink-faded">{field.name}</span>
										<p>{field.textValue}</p>
									</div>
								{/each}
							</div>
						{/if}

						<div
							bind:this={photosSection}
							tabindex="-1"
							class="border-t border-ruled-line pt-lg outline-none"
						>
							<AttachmentGallery
								bind:this={gallery}
								itemId={item.id}
								attachments={item.attachments}
								disabled={true}
								onUpload={uploadAttachment}
								onSetPrimary={setPrimaryAttachment}
								onDelete={deleteAttachment}
							/>
						</div>

						<div class="flex flex-wrap gap-sm border-t border-ruled-line pt-lg">
							{#if homeboxUrl}
								<Button variant="line" size="sm" onclick={openInHomebox}>
									<ExternalLink size={16} />
									Open in Homebox
								</Button>
							{/if}
							{#if printerSettings.printingAvailable}
								<Button
									variant="line"
									size="sm"
									onclick={() => void itemDetailWorkflow.printTag()}
									disabled={printerSettings.printDisabledReason !== null}
									loading={itemDetailWorkflow.isPrinting}
								>
									<Printer size={16} />
									{itemDetailWorkflow.isTagged ? 'Reprint tag' : 'Print tag'}
								</Button>
							{/if}
							<Button variant="danger" size="sm" onclick={() => (showDeleteConfirm = true)}>
								<Trash2 size={16} />
								Delete
							</Button>
						</div>
						{#if printerSettings.printingAvailable && printerSettings.printDisabledReason}
							<p class="-mt-sm text-caption text-ink-faded">
								{printerSettings.printDisabledReason}
							</p>
						{/if}
					</div>
				{:else if draft}
					<!-- EDIT MODE -->
					<div class="space-y-lg">
						<ItemCoreFields
							bind:name={draft.name}
							bind:quantity={draft.quantity}
							bind:description={draft.description}
							idPrefix="item-detail"
						/>

						<AssetIdInput
							value={draft.assetId}
							onChange={handleAssetIdChange}
							excludeItemId={item.id}
							onRefusalChange={(refused) => (assetIdRefused = refused)}
						/>

						<LocationSelector bind:value={draft.locationId} idPrefix="item-detail" />

						<TagSelector selectedIds={draft.tagIds} onToggle={toggleTag} />

						<ItemExtendedFields
							bind:manufacturer={draft.manufacturer}
							bind:modelNumber={draft.modelNumber}
							bind:serialNumber={draft.serialNumber}
							bind:purchasePrice={draft.purchasePrice}
							bind:purchaseFrom={draft.purchaseFrom}
							bind:notes={draft.notes}
							expanded={showExtendedFields}
							onToggle={() => (showExtendedFields = !showExtendedFields)}
							idPrefix="item-detail"
						/>

						{#if Object.keys(draft.customFields).length > 0}
							<ItemCustomFields
								bind:customFields={draft.customFields}
								expanded={showCustomFields}
								onToggle={() => (showCustomFields = !showCustomFields)}
								idPrefix="item-detail"
							/>
						{/if}

						<div class="flex gap-lg border-t border-ruled-line pt-lg">
							<label class="flex items-center gap-sm text-label text-ink-faded">
								<input type="checkbox" bind:checked={draft.insured} class="h-4 w-4" />
								Insured
							</label>
							<label class="flex items-center gap-sm text-label text-ink-faded">
								<input type="checkbox" bind:checked={draft.archived} class="h-4 w-4" />
								Archived
							</label>
						</div>

						<div class="border-t border-ruled-line pt-lg">
							<AttachmentGallery
								itemId={item.id}
								attachments={item.attachments}
								disabled={false}
								onUpload={uploadAttachment}
								onSetPrimary={setPrimaryAttachment}
								onDelete={deleteAttachment}
							/>
						</div>

						{#if itemDetailWorkflow.error}
							<p class="text-label text-late-red">{itemDetailWorkflow.error}</p>
						{/if}

						<div
							class="bottom-nav-offset sticky flex gap-md border-t border-ruled-line bg-card-stock pt-lg"
						>
							<Button
								variant="line"
								full
								onclick={cancelEdit}
								disabled={itemDetailWorkflow.isSaving}
							>
								Cancel
							</Button>
							<Button
								variant="primary"
								full
								onclick={saveEdit}
								disabled={assetIdRefused}
								loading={itemDetailWorkflow.isSaving}
							>
								Save
							</Button>
						</div>
					</div>
				{/if}
			</Card>
		{/if}
	</div>
</AppContainer>

<Modal bind:open={showMoveModal} title="Move Item">
	<div class="space-y-lg">
		<LocationSelector bind:value={moveLocationId} idPrefix="move-item" fallbackDisplay="Root" />
		<div class="flex gap-md">
			<Button variant="line" full onclick={() => (showMoveModal = false)}>Cancel</Button>
			<Button variant="primary" full onclick={confirmMove} loading={itemDetailWorkflow.isSaving}>
				Move
			</Button>
		</div>
	</div>
</Modal>

<ConfirmDialog
	open={showDeleteConfirm}
	title="Delete Item"
	message={`Delete "${item?.name ?? 'this item'}"? This cannot be undone.`}
	confirmLabel="Delete"
	danger
	onConfirm={confirmDelete}
	onCancel={() => (showDeleteConfirm = false)}
/>

{#if deleting}
	<div class="fixed inset-0 z-modal flex items-center justify-center bg-oak/60">
		<Loader message="Deleting…" />
	</div>
{/if}
