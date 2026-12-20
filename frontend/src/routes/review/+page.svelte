<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, onDestroy } from 'svelte';
	import { vision } from '$lib/api/vision';
	import { getConfig } from '$lib/api/settings';
	import { tags as tagsApi } from '$lib/api/tags';
	import { tagStore } from '$lib/stores/tags.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { scanWorkflow } from '$lib/workflows/scan.svelte';
	import { createObjectUrlManager } from '$lib/utils/objectUrl';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import type { ReviewItem } from '$lib/types';
	import Button from '$lib/components/Button.svelte';
	import StepIndicator from '$lib/components/StepIndicator.svelte';
	import ThumbnailEditor from '$lib/components/ThumbnailEditor.svelte';
	import {
		ItemCoreFields,
		ItemExtendedFields,
		ItemCustomFields,
		AssetIdInput,
		TagPickerModal,
	} from '$lib/components/form';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import ImagesPanel from '$lib/components/ImagesPanel.svelte';
	import AiCorrectionPanel from '$lib/components/AiCorrectionPanel.svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import DuplicateWarningIcon from '$lib/components/DuplicateWarningIcon.svelte';
	import InfoTooltip from '$lib/components/InfoTooltip.svelte';
	import { workflowLogger as log } from '$lib/utils/logger';
	import { longpress } from '$lib/actions/longpress';
	import {
		SquarePen,
		ImageIcon,
		ChevronsRight,
		ChevronLeft,
		Check,
		ExternalLink,
		Images,
		Tags as TagsIcon,
	} from 'lucide-svelte';

	// Capture limits (loaded from config, with safe defaults)
	let maxImages = $state(30);
	let maxFileSizeMb = $state(10);

	// Get workflow reference
	const workflow = scanWorkflow;

	// Object URL manager for cleanup
	const urlManager = createObjectUrlManager();

	// Derived state from workflow
	const detectedItems = $derived(workflow.state.detectedItems);
	const currentIndex = $derived(workflow.state.currentReviewIndex);
	const currentItem = $derived(workflow.currentItem);
	const images = $derived(workflow.state.images);
	const hasPrevious = $derived(workflow.state.hasPrevious);
	const confirmedItems = $derived(workflow.state.confirmedItems);
	// True when the item currently shown has already been confirmed (the user
	// navigated Back to it) - re-confirming it is then an edit, not a duplicate.
	const isCurrentItemConfirmed = $derived(
		!!currentItem?.reviewKey && confirmedItems.some((c) => c.reviewKey === currentItem.reviewKey)
	);

	// Local UI state
	let editedItem = $state<ReviewItem | null>(null);
	let showExtendedFields = $state(false);
	let showCustomFields = $state(false);
	let showImagesPanel = $state(false);
	let showAiCorrection = $state(false);
	let tagModalOpen = $state(false);
	let showThumbnailEditor = $state(false);
	let isProcessing = $state(false);
	let allImages = $state<File[]>([]);
	let showConfirmAllDialog = $state(false);
	// Whether AssetIdInput's built-in QR scanner overlay is open (see onScannerToggle below)
	let assetIdScannerOpen = $state(false);
	// Homebox instance URL, for the duplicate-match "View in Homebox" deep link
	let homeboxUrl = $state('');

	// Track original images to detect modifications (for invalidating compressed URLs)
	let originalImageSet = $state<Set<File>>(new Set());

	// Check if item has any extended field data
	function hasExtendedFieldData(item: ReviewItem | null): boolean {
		if (!item) return false;
		return !!(
			item.manufacturer ||
			item.model_number ||
			item.serial_number ||
			item.purchase_price ||
			item.purchase_from ||
			item.notes
		);
	}

	// Check if item has any custom field data
	function hasCustomFieldData(item: ReviewItem | null): boolean {
		if (!item?.custom_fields) return false;
		return Object.keys(item.custom_fields).length > 0;
	}

	// Sync editedItem when currentItem changes
	$effect(() => {
		if (currentItem) {
			editedItem = { ...currentItem };
			// Build unified images array: original first, then additional
			const imageArray = [
				...(currentItem.originalFile ? [currentItem.originalFile] : []),
				...(currentItem.additionalImages || []),
			];
			allImages = imageArray;
			showExtendedFields = hasExtendedFieldData(currentItem);
			showCustomFields = hasCustomFieldData(currentItem);
			showImagesPanel = false;
			showAiCorrection = false;
		}
	});

	// Accordion behavior: when one panel opens, close the others
	function toggleExtendedFields() {
		showExtendedFields = !showExtendedFields;
		if (showExtendedFields) {
			showCustomFields = false;
			showImagesPanel = false;
			showAiCorrection = false;
		}
	}

	function toggleCustomFields() {
		showCustomFields = !showCustomFields;
		if (showCustomFields) {
			showExtendedFields = false;
			showImagesPanel = false;
			showAiCorrection = false;
		}
	}

	function toggleImagesPanel() {
		showImagesPanel = !showImagesPanel;
		if (showImagesPanel) {
			showExtendedFields = false;
			showCustomFields = false;
			showAiCorrection = false;
		}
	}

	function toggleAiCorrection() {
		showAiCorrection = !showAiCorrection;
		if (showAiCorrection) {
			showExtendedFields = false;
			showCustomFields = false;
			showImagesPanel = false;
		}
	}

	// Apply route guard
	onMount(async () => {
		// Wait for auth initialization to complete to avoid race conditions
		// where we check isAuthenticated before initializeAuth clears expired tokens
		await getInitPromise();

		if (!routeGuards.review()) return;

		// Load capture limits from config
		try {
			const config = await getConfig();
			maxImages = config.capture_max_images;
			maxFileSizeMb = config.capture_max_file_size_mb;
			homeboxUrl = config.homebox_url;
		} catch (error) {
			log.warn('Failed to load capture config, using defaults', error);
		}
	});

	/** Build a link to an item's Homebox detail page by UUID (not asset ID). */
	function getItemUrl(itemId: string): string | null {
		if (!homeboxUrl) return null;
		const base = homeboxUrl.replace(/\/$/, '');
		return `${base}/item/${itemId}`;
	}

	// Cleanup on component unmount
	onDestroy(() => {
		urlManager.cleanup();
	});

	// Watch for status changes
	$effect(() => {
		if (workflow.state.status === 'confirming') {
			goto(resolve('/summary'));
		}
	});

	function goBack() {
		workflow.backToCapture();
		goto(resolve('/capture'));
	}

	function skipItem() {
		workflow.skipItem();

		// Scroll to top for next item
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	/**
	 * Navigate to the previous item. Like Skip, this discards any unsaved
	 * edits to the item being left - only Confirm persists edits, matching
	 * the existing Skip behavior.
	 */
	function previousItem() {
		if (!hasPrevious || isProcessing) return;
		workflow.previousItem();

		// Scroll to top for the previous item
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	/** Pure forward navigation (peek at the next item without confirming/skipping the current one). */
	function nextItemPeek() {
		if (isProcessing) return;
		workflow.nextItem();
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	/**
	 * Review-screen keyboard shortcuts: ← / → to navigate, Enter or 'c' to
	 * confirm, 's' to skip, Shift+Enter to open the Confirm All dialog.
	 *
	 * Deliberately no-ops while typing in a form field, while any overlay on
	 * this page is open (thumbnail editor, images panel, AI correction panel,
	 * confirm-all dialog, or the Asset ID field's QR scanner), while a
	 * request is in flight, or when an unhandled modifier key is held.
	 */
	function handleKeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement | null;
		if (target) {
			const tag = target.tagName;
			if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
				return;
			}
		}

		if (
			isProcessing ||
			showThumbnailEditor ||
			showImagesPanel ||
			showAiCorrection ||
			showConfirmAllDialog ||
			assetIdScannerOpen
		) {
			return;
		}

		if (event.ctrlKey || event.metaKey || event.altKey) return;

		if (event.shiftKey) {
			if (event.key === 'Enter' && remainingCount > 0) {
				event.preventDefault();
				handleLongPressConfirm();
			}
			return;
		}

		switch (event.key) {
			case 'ArrowLeft':
				event.preventDefault();
				previousItem();
				break;
			case 'ArrowRight':
				event.preventDefault();
				nextItemPeek();
				break;
			case 'Enter':
			case 'c':
			case 'C':
				event.preventDefault();
				confirmItem();
				break;
			case 's':
			case 'S':
				event.preventDefault();
				skipItem();
				break;
		}
	}

	/**
	 * Prepare the edited item for confirmation by syncing images and clearing stale URLs.
	 * Returns the prepared item ready for confirmation.
	 */
	function prepareItemForConfirmation(): ReviewItem | null {
		if (!editedItem) return null;

		// Check if images were modified (added, removed, or reordered)
		// If so, compressed URLs are stale and must be cleared
		const imagesModified = (() => {
			// Check if count changed
			if (allImages.length !== originalImageSet.size) return true;
			// Check if any image was removed or a new one added
			for (const img of allImages) {
				if (!originalImageSet.has(img)) return true;
			}
			// Check if order changed - compare full array order, not just primary
			// This ensures reordering additional images also invalidates compressed data
			const originalArray = currentItem?.originalFile
				? [currentItem.originalFile, ...(currentItem.additionalImages || [])]
				: [];
			for (let i = 0; i < allImages.length; i++) {
				if (allImages[i] !== originalArray[i]) return true;
			}
			return false;
		})();

		// Sync unified allImages back to item structure
		// First image becomes "original", rest become "additional"
		if (allImages.length > 0) {
			editedItem.originalFile = allImages[0];
			editedItem.additionalImages = allImages.slice(1);
		} else {
			// No images left - clear everything including custom thumbnail
			editedItem.originalFile = undefined;
			editedItem.additionalImages = [];
			editedItem.customThumbnail = undefined;
		}

		// Clear stale compressed URLs if images were modified
		if (imagesModified) {
			editedItem.compressedDataUrl = undefined;
			editedItem.compressedAdditionalDataUrls = undefined;
		}

		return editedItem;
	}

	function confirmItem() {
		const item = prepareItemForConfirmation();
		if (!item) return;

		workflow.confirmItem(item);

		// Scroll to top for next item
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	function handleLongPressConfirm() {
		showConfirmAllDialog = true;
	}

	function handleConfirmAll() {
		// Prepare the current item with any user edits
		const preparedItem = prepareItemForConfirmation();

		// Use the workflow method that handles confirming all items including the current one
		workflow.confirmAllRemainingItems(preparedItem ?? undefined);
		showConfirmAllDialog = false;

		// Navigate to summary
		goto(resolve('/summary'));
	}

	// Calculate remaining items count for dialog
	const remainingCount = $derived(detectedItems.length - currentIndex);

	function toggleTag(tagId: string) {
		if (!editedItem) return;

		const currentTags = editedItem.tag_ids || [];
		if (currentTags.includes(tagId)) {
			editedItem.tag_ids = currentTags.filter((id) => id !== tagId);
		} else {
			editedItem.tag_ids = [...currentTags, tagId];
		}
	}

	/**
	 * Create a new tag in Homebox, add it to the store, and select it on the current item.
	 * `aiSuggested` marks it as AI-chosen (for the AI-suggested-tags flow) rather than a
	 * tag the user typed in manually via the tag picker's search box.
	 */
	async function createAndSelectTag(name: string, aiSuggested: boolean) {
		if (!editedItem) return;
		const newTag = await tagsApi.create({ name });
		tagStore.addTag(newTag);
		toggleTag(newTag.id);
		if (aiSuggested) {
			editedItem.ai_tag_ids = [...(editedItem.ai_tag_ids ?? []), newTag.id];
		}
	}

	/** Handle asset ID changes */
	function handleAssetIdChange(value: string | null) {
		if (!editedItem) return;
		editedItem.asset_id = value;
	}

	async function handleAiCorrection(correctionPrompt: string) {
		if (!editedItem) return;

		const sourceImage = images[editedItem.sourceImageIndex];
		if (!sourceImage) {
			showToast('Original image not found', 'error');
			return;
		}

		isProcessing = true;

		try {
			const response = await vision.correct(
				sourceImage.file,
				{
					name: editedItem.name,
					quantity: editedItem.quantity,
					description: editedItem.description,
					manufacturer: editedItem.manufacturer,
					model_number: editedItem.model_number,
					serial_number: editedItem.serial_number,
					purchase_price: editedItem.purchase_price,
					purchase_from: editedItem.purchase_from,
					notes: editedItem.notes,
				},
				correctionPrompt
			);

			if (response.items.length > 0) {
				const corrected = response.items[0];
				editedItem = {
					...editedItem,
					name: corrected.name,
					quantity: corrected.quantity,
					description: corrected.description ?? null,
					tag_ids: corrected.tag_ids ?? null,
					manufacturer: corrected.manufacturer ?? null,
					model_number: corrected.model_number ?? null,
					serial_number: corrected.serial_number ?? null,
					purchase_price: corrected.purchase_price ?? null,
					purchase_from: corrected.purchase_from ?? null,
					notes: corrected.notes ?? null,
					custom_fields: corrected.custom_fields ?? editedItem.custom_fields,
				};

				// Visual feedback is sufficient - form updates are visible
				showAiCorrection = false;
			}
		} catch (error) {
			log.error('AI correction failed:', error);
			showToast(error instanceof Error ? error.message : 'Correction failed', 'error');
		} finally {
			isProcessing = false;
		}
	}

	// Derived images with data URLs for thumbnail editor
	const availableImages = $derived(
		allImages.map((file) => ({
			file,
			dataUrl: urlManager.getUrl(file),
		}))
	);

	// Open thumbnail editor
	function openThumbnailEditor() {
		if (!editedItem) return;
		showThumbnailEditor = true;
	}

	// Handle thumbnail save from editor
	function handleThumbnailSave(
		dataUrl: string,
		sourceImageIndex: number,
		transform: import('$lib/types').ThumbnailTransform
	) {
		if (!editedItem) return;

		editedItem.customThumbnail = dataUrl;
		editedItem.thumbnailTransform = transform;

		// If thumbnail was created from a non-primary image, reorder so it becomes primary
		if (sourceImageIndex > 0 && sourceImageIndex < allImages.length) {
			const selectedImage = allImages[sourceImageIndex];
			const reorderedImages = [
				selectedImage,
				...allImages.slice(0, sourceImageIndex),
				...allImages.slice(sourceImageIndex + 1),
			];
			allImages = reorderedImages;
			// Update transform's sourceImageIndex since we reordered
			editedItem.thumbnailTransform.sourceImageIndex = 0;
		}

		showThumbnailEditor = false;
	}

	// Derived display thumbnail - custom takes precedence, then first image
	const displayThumbnail = $derived.by(() => {
		if (!editedItem) return null;
		if (editedItem.customThumbnail) return editedItem.customThumbnail;
		if (allImages.length > 0) return urlManager.getUrl(allImages[0]);
		return null;
	});

	// Sync object URLs when images change (cleanup removed files only)
	$effect(() => {
		urlManager.sync(allImages);
	});
</script>

<svelte:head>
	<title>Review Items - Homebox Companion</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<div class="animate-in pb-32">
	<StepIndicator currentStep={3} />

	<h2 class="mb-xs font-interface text-headline text-ink">Review Items</h2>
	<p class="mb-section font-interface text-body text-ink-faded">Edit or skip detected items</p>

	<BackLink href="/capture" label="Back to Capture" onclick={goBack} disabled={isProcessing} />

	{#if editedItem}
		{@const thumbnail = displayThumbnail}

		<div
			class="mb-lg overflow-hidden rounded-card border border-card-edge bg-card-stock text-ink shadow-card-lift"
		>
			<!-- Thumbnail section -->
			{#if thumbnail}
				<div class="group relative aspect-video bg-tab-ledge">
					<img src={thumbnail} alt={editedItem.name} class="h-full w-full object-contain" />
					<!-- Edit overlay - always visible on mobile, hover on desktop -->
					<button
						type="button"
						class="absolute bottom-md right-md flex min-h-touch items-center gap-sm rounded-control bg-black/70 px-md py-sm font-interface text-label font-medium text-white transition-all hover:bg-black/90 focus:outline-none focus:ring-2 focus:ring-white/50 md:opacity-0 md:group-hover:opacity-100"
						onclick={openThumbnailEditor}
						aria-label="Edit thumbnail image"
					>
						<SquarePen size={16} />
						<span>Edit Thumbnail</span>
					</button>
					{#if editedItem.customThumbnail}
						<span
							class="absolute left-md top-md rounded-tag bg-black/70 px-sm py-xs font-interface text-caption font-medium text-white"
						>
							Custom
						</span>
					{/if}
				</div>
			{:else}
				<!-- No image placeholder -->
				<div
					class="flex aspect-video flex-col items-center justify-center bg-tab-ledge text-ink-faded"
				>
					<ImageIcon class="mb-sm" size={64} />
					<p class="font-interface text-body">No image available</p>
					<p class="mt-xs font-interface text-caption">Add photos below</p>
				</div>
			{/if}

			<!-- Duplicate warning banner -->
			{#if editedItem.duplicate_match}
				{@const duplicateUrl = getItemUrl(editedItem.duplicate_match.item_id)}
				<div
					class="mx-lg mt-lg flex flex-col gap-md rounded-card border border-dashed border-ink-pencil bg-oak-raised p-md"
				>
					<div class="flex items-center gap-md">
						<DuplicateWarningIcon match={editedItem.duplicate_match} />
						<div class="font-interface text-label">
							<p class="font-bold text-ink">Possible Duplicate</p>
							<p class="text-ink-faded">This item may already exist in your inventory</p>
							<p class="mt-hairline font-record text-caption text-ink-faded">
								Serial number "{editedItem.duplicate_match.serial_number}" found in "{editedItem
									.duplicate_match.item_name}"
							</p>
						</div>
					</div>
					<div class="flex flex-wrap gap-sm">
						{#if duplicateUrl}
							<!-- eslint-disable svelte/no-navigation-without-resolve -- External URL, not an app route -->
							<a
								href={duplicateUrl}
								target="_blank"
								rel="noopener noreferrer"
								class="relative inline-flex min-h-9 items-center gap-[6px] rounded-control border border-card-edge bg-card-stock px-md font-interface text-label font-medium text-ink transition-colors after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-[''] hover:border-ink-pencil focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
							>
								<ExternalLink size={14} />
								View in Homebox
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						{/if}
						<button
							type="button"
							onclick={skipItem}
							disabled={isProcessing}
							class="relative inline-flex min-h-9 items-center gap-[6px] rounded-control border border-card-edge bg-card-stock px-md font-interface text-label font-medium text-ink transition-colors after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-[''] hover:border-ink-pencil focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink disabled:cursor-not-allowed disabled:opacity-50"
						>
							<ChevronsRight size={14} />
							Skip — already have this
						</button>
					</div>
				</div>
			{/if}

			<div class="space-y-section p-lg">
				<!-- Core fields: name, quantity, description -->
				<ItemCoreFields
					bind:name={editedItem.name}
					bind:quantity={editedItem.quantity}
					bind:description={editedItem.description}
					idPrefix="review"
				/>

				<!-- Asset ID field -->
				<AssetIdInput
					value={editedItem.asset_id ?? null}
					onChange={handleAssetIdChange}
					onScannerToggle={(open) => (assetIdScannerOpen = open)}
				/>

				<!-- Tags -->
				<div>
					<span class="label">Tags</span>
					<div class="flex flex-wrap items-center gap-sm">
						{#each editedItem.tag_ids ?? [] as tagId (tagId)}
							{@const tagName = tagStore.getTagName(tagId)}
							{#if tagName}
								{@const isAiChosen = (editedItem.ai_tag_ids ?? []).includes(tagId)}
								<button
									type="button"
									class={isAiChosen ? 'label-chip-ai' : 'label-chip-selected'}
									onclick={() => toggleTag(tagId)}
									aria-label="Remove tag {tagName}"
								>
									{#if isAiChosen}
										<Images size={12} />
									{/if}
									{tagName}
								</button>
							{/if}
						{/each}
						<button type="button" class="label-chip" onclick={() => (tagModalOpen = true)}>
							<TagsIcon size={14} />
							{(editedItem.tag_ids ?? []).length > 0 ? 'Edit Tags' : 'Add Tags'}
						</button>
					</div>
				</div>

				<!-- Extended fields panel -->
				<ItemExtendedFields
					bind:manufacturer={editedItem.manufacturer}
					bind:modelNumber={editedItem.model_number}
					bind:serialNumber={editedItem.serial_number}
					bind:purchasePrice={editedItem.purchase_price}
					bind:purchaseFrom={editedItem.purchase_from}
					bind:notes={editedItem.notes}
					expanded={showExtendedFields}
					onToggle={toggleExtendedFields}
					idPrefix="review"
				/>

				<!-- Custom fields panel (only when custom fields are configured) -->
				{#if editedItem.custom_fields && Object.keys(editedItem.custom_fields).length > 0}
					<ItemCustomFields
						bind:customFields={editedItem.custom_fields}
						expanded={showCustomFields}
						onToggle={toggleCustomFields}
						idPrefix="review"
					/>
				{/if}

				<!-- Images panel -->
				<ImagesPanel
					bind:images={allImages}
					customThumbnail={editedItem.customThumbnail}
					onCustomThumbnailClear={() => {
						if (editedItem) {
							editedItem.customThumbnail = undefined;
						}
					}}
					expanded={showImagesPanel}
					onToggle={toggleImagesPanel}
					{maxFileSizeMb}
					{maxImages}
				/>

				<!-- AI Correction panel -->
				<AiCorrectionPanel
					expanded={showAiCorrection}
					loading={isProcessing}
					onToggle={toggleAiCorrection}
					onCorrect={handleAiCorrection}
				/>
			</div>
		</div>
	{:else}
		<div class="py-12 text-center font-interface text-body text-ink-faded">
			<p>No items to review</p>
		</div>
	{/if}

	{#if showThumbnailEditor && editedItem && allImages.length > 0}
		<ThumbnailEditor
			images={availableImages}
			itemName={editedItem.name}
			initialTransform={editedItem.thumbnailTransform}
			onSave={handleThumbnailSave}
			onClose={() => (showThumbnailEditor = false)}
		/>
	{/if}
</div>

<!-- Sticky action footer -->
{#if editedItem}
	<div class="bottom-nav-offset fixed left-0 right-0 z-40 border-t border-card-edge bg-oak-raised">
		<AppContainer>
			<!-- Item counter in footer for mobile - positioned above bottom nav -->
			<div class="flex items-center justify-center gap-sm py-md md:hidden">
				<span class="font-interface text-label font-medium text-ink-faded">
					Item {currentIndex + 1} of {detectedItems.length}
				</span>
				{#if isCurrentItemConfirmed}
					<span
						class="rounded-tag border border-ok-green px-sm py-hairline font-interface text-caption font-medium text-ink"
					>
						Confirmed
					</span>
				{/if}
			</div>
			<!-- Action buttons -->
			<div class="flex gap-md px-lg pb-lg">
				<button
					type="button"
					onclick={previousItem}
					disabled={isProcessing || !hasPrevious}
					aria-label="Back to previous item"
					title="Back to previous item"
					class="flex h-11 w-11 shrink-0 items-center justify-center rounded-control border border-card-edge bg-oak-raised text-ink-faded transition-colors hover:border-ink-pencil hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink disabled:cursor-not-allowed disabled:opacity-40"
				>
					<ChevronLeft size={20} />
				</button>
				<div class="flex-1">
					<Button variant="line" full onclick={skipItem} disabled={isProcessing}>
						<ChevronsRight size={20} />
						<span>Skip</span>
					</Button>
				</div>
				<div
					class="flex flex-1 items-center gap-xs"
					use:longpress={{ onLongPress: handleLongPressConfirm, disabled: isProcessing }}
				>
					<Button variant="primary" full onclick={confirmItem} disabled={isProcessing}>
						<Check size={20} />
						<span>Confirm</span>
					</Button>
					<InfoTooltip text="Long-press to confirm all remaining items at once." />
				</div>
			</div>
			<!-- Keyboard shortcut hint - desktop only -->
			<div
				class="hidden justify-center gap-lg pb-md font-interface text-caption text-ink-faded md:flex"
			>
				<span><kbd class="kbd">←</kbd> <kbd class="kbd">→</kbd> navigate</span>
				<span><kbd class="kbd">Enter</kbd>/<kbd class="kbd">c</kbd> confirm</span>
				<span><kbd class="kbd">s</kbd> skip</span>
				<span><kbd class="kbd">Shift</kbd>+<kbd class="kbd">Enter</kbd> confirm all</span>
			</div>
		</AppContainer>
	</div>
{/if}

<!-- Confirm All Dialog -->
<ConfirmDialog
	open={showConfirmAllDialog}
	title="Confirm All Remaining Items"
	message="Confirm all {remainingCount} remaining {remainingCount === 1
		? 'item'
		: 'items'} and proceed to review & submit?"
	confirmLabel="Confirm All"
	cancelLabel="Cancel"
	onConfirm={handleConfirmAll}
	onCancel={() => (showConfirmAllDialog = false)}
/>

<!-- Tag Picker Modal -->
{#if editedItem}
	<TagPickerModal
		bind:open={tagModalOpen}
		selectedIds={editedItem.tag_ids ?? []}
		aiTagIds={editedItem.ai_tag_ids ?? []}
		suggestedNames={editedItem.suggested_tags ?? []}
		onToggle={toggleTag}
		onCreateTag={createAndSelectTag}
		onClose={() => (tagModalOpen = false)}
	/>
{/if}
