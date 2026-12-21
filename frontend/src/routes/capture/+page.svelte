<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { slide } from 'svelte/transition';
	import { resetLocationState } from '$lib/stores/locations.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { markSessionExpired } from '$lib/stores/auth.svelte';
	import { scanWorkflow } from '$lib/workflows/scan.svelte';
	import { hasToken } from '$lib/utils/token';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { createLogger } from '$lib/utils/logger';
	import { getConfig } from '$lib/api/settings';
	import Button from '$lib/components/Button.svelte';
	import AppContainer from '$lib/components/AppContainer.svelte';
	import StepIndicator from '$lib/components/StepIndicator.svelte';
	import AnalysisProgressBar from '$lib/components/AnalysisProgressBar.svelte';
	import StatusIcon from '$lib/components/StatusIcon.svelte';
	import { AssetIdInput } from '$lib/components/form';
	import type { HolderRef } from '$lib/api/entities';
	import InfoTooltip from '$lib/components/InfoTooltip.svelte';
	import PhotoCropper from '$lib/components/PhotoCropper.svelte';
	import {
		TriangleAlert,
		RefreshCw,
		ChevronRight,
		ChevronLeft,
		Trash2,
		ChevronDown,
		X,
		Camera,
		Upload,
		Image,
		MapPin,
		Lightbulb,
	} from 'lucide-svelte';

	const log = createLogger({ prefix: 'Capture' });

	// Capture limits (loaded from config, with safe defaults)
	let maxImages = $state(30);
	let maxFileSizeMb = $state(10);

	let fileInput: HTMLInputElement;
	let cameraInput: HTMLInputElement;

	// Local UI state (not workflow state)
	let expandedImages = new SvelteSet<number>();
	let additionalImageInputs: { [key: number]: HTMLInputElement } = {};
	let additionalCameraInputs: { [key: number]: HTMLInputElement } = {};
	let analysisAnimationComplete = $state(false);
	let isStartingAnalysis = $state(false);

	// Queue of newly selected photos awaiting the crop step, processed one at a
	// time (the crop modal is a full-screen overlay, so only one is ever "in
	// flight" - queueing just handles multi-file selects/pastes in order).
	interface PendingCrop {
		file: File;
		dataUrl: string;
		kind: 'main' | 'additional';
		imageIndex?: number;
	}
	let cropQueue = $state<PendingCrop[]>([]);
	let activeCrop = $derived(cropQueue[0] ?? null);

	// Track object URLs for cleanup (prevents memory leaks)
	// Note: We only revoke URLs when images are explicitly removed, NOT on component
	// destroy. This is because the workflow state persists across navigation, and
	// we need the URLs to remain valid if the user navigates back to this page.
	// The browser automatically cleans up Object URLs when the page/tab is closed.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Internal tracking, not reactive state
	const createdObjectUrls = new Set<string>();

	/** Create an object URL and track it for cleanup */
	function createTrackedObjectUrl(file: File): string {
		const url = URL.createObjectURL(file);
		createdObjectUrls.add(url);
		return url;
	}

	/** Revoke an object URL and remove from tracking */
	function revokeObjectUrl(url: string): void {
		// Only revoke if we created this URL (it's in our tracking set)
		// This handles the case where user navigates back and URLs were
		// created in a previous component instance
		if (createdObjectUrls.has(url)) {
			URL.revokeObjectURL(url);
			createdObjectUrls.delete(url);
			log.debug(`Revoked object URL (${createdObjectUrls.size} remaining)`);
		} else {
			// URL was created by a previous component instance - still try to revoke
			// to free memory, but don't log errors since this is expected behavior
			try {
				URL.revokeObjectURL(url);
			} catch {
				// Ignore - URL may have already been revoked or is invalid
			}
		}
	}

	// Get workflow state for reading
	const workflow = scanWorkflow;

	// Derived values from workflow state
	// Using getter pattern to ensure reactivity with class-based $state
	let images = $derived(workflow.state.images);
	let status = $derived(workflow.state.status);
	let isAnalyzing = $derived(status === 'analyzing');
	let progress = $derived(workflow.state.analysisProgress);
	let imageStatuses = $derived(workflow.state.imageStatuses);
	let locationPath = $derived(workflow.state.locationPath);
	let parentItemName = $derived(workflow.state.parentItemName);

	// Analysis status counts (computed once for efficiency)
	let failedImageCount = $derived(
		Object.values(imageStatuses).filter((s) => s === 'failed').length
	);
	let succeededImageCount = $derived(
		Object.values(imageStatuses).filter((s) => s === 'success').length
	);
	let detectedItemCount = $derived(workflow.state.detectedItems.length);

	// Total image count including additional images (for limit enforcement)
	let totalImageCount = $derived(
		images.reduce((count, img) => count + 1 + (img.additionalFiles?.length || 0), 0)
	);

	// True while analyzing OR while the completion animation is playing
	// This prevents UI elements from appearing/disappearing during animation
	let showAnalyzingUI = $derived(
		isAnalyzing || (status === 'reviewing' && !analysisAnimationComplete)
	);

	// Cleanup orphaned Object URLs when workflow is reset (images array becomes empty)
	// This handles cases like workflow.startNew() or workflow.reset()
	let previousImageCount = 0;
	$effect(() => {
		const currentCount = images.length;
		// If images were cleared (went to 0 from non-zero), revoke all tracked URLs
		if (previousImageCount > 0 && currentCount === 0) {
			log.debug(`Workflow reset detected, revoking ${createdObjectUrls.size} orphaned URLs`);
			for (const url of createdObjectUrls) {
				URL.revokeObjectURL(url);
			}
			createdObjectUrls.clear();
		}
		previousImageCount = currentCount;
	});

	// Apply route guard: requires auth, location, and not in reviewing state
	onMount(async () => {
		// Wait for auth initialization to complete to avoid race conditions
		// where we check isAuthenticated before initializeAuth clears expired tokens
		await getInitPromise();

		if (!routeGuards.capture()) return;

		// Load capture limits from config
		try {
			const config = await getConfig();
			maxImages = config.capture_max_images;
			maxFileSizeMb = config.capture_max_file_size_mb;
		} catch (error) {
			log.warn('Failed to load capture config, using defaults', error);
		}

		// If workflow is complete (just finished submission), reset for a new scan session
		if (workflow.state.status === 'complete') {
			log.info('Workflow complete, resetting for new scan session');
			workflow.startNew();
		}
	});

	// Watch for workflow errors
	$effect(() => {
		if (workflow.state.error) {
			showToast(workflow.state.error, 'error');
			workflow.clearError();
		}
	});

	// Handle analysis animation completion - navigate directly to avoid CaptureButtons appearing
	function handleAnalysisComplete() {
		analysisAnimationComplete = true;
		// Clear progress after animation finishes
		workflow.clearAnalysisProgress();

		// Navigate immediately to prevent UI shift from buttons reappearing
		if (workflow.state.status === 'reviewing') {
			goto(resolve('/review'));
		}
	}

	// ==========================================================================
	// FILE HANDLING
	// ==========================================================================

	/** Check if file exceeds size limit and show toast if so */
	function isFileTooLarge(file: File): boolean {
		if (file.size > maxFileSizeMb * 1024 * 1024) {
			showToast(`File ${file.name} is too large (max ${maxFileSizeMb}MB)`, 'warning');
			return true;
		}
		return false;
	}

	function handleFileSelect(e: Event) {
		const input = e.target as HTMLInputElement;
		if (!input.files) return;

		// Track count locally for limit enforcement
		let currentCount = totalImageCount;

		for (const file of Array.from(input.files)) {
			if (currentCount >= maxImages) {
				showToast(`Maximum ${maxImages} images allowed`, 'warning');
				break;
			}

			if (isFileTooLarge(file)) continue;

			currentCount++;

			// Use Object URL instead of base64 data URL - much more memory efficient
			// Object URLs are tiny strings that reference the File blob in memory
			// instead of duplicating the entire file as a base64 string
			const previewUrl = createTrackedObjectUrl(file);

			// Queue for the crop step instead of adding directly - the photo is
			// added to the workflow once the user saves or skips the crop.
			cropQueue = [...cropQueue, { file, dataUrl: previewUrl, kind: 'main' }];
		}

		input.value = '';
	}

	function handleAdditionalImageSelect(imageIndex: number, e: Event) {
		const input = e.target as HTMLInputElement;
		if (!input.files) return;

		// Track how many more we can accept
		const remainingSlots = maxImages - totalImageCount;
		let queuedCount = 0;

		for (const file of Array.from(input.files)) {
			// Check total image limit (including additional images)
			if (queuedCount >= remainingSlots) {
				showToast(`Maximum ${maxImages} images allowed`, 'warning');
				break;
			}

			if (isFileTooLarge(file)) continue;

			// Use Object URL instead of base64 - much more memory efficient
			const previewUrl = createTrackedObjectUrl(file);
			queuedCount++;

			// Queue for the crop step instead of adding directly.
			cropQueue = [...cropQueue, { file, dataUrl: previewUrl, kind: 'additional', imageIndex }];
		}

		input.value = '';
	}

	/** Handle paste event on the description input to add images from clipboard */
	function handlePaste(imageIndex: number, e: ClipboardEvent) {
		const clipboardData = e.clipboardData;
		if (!clipboardData) return;

		// Check for image files in clipboard
		const imageFiles: File[] = [];
		for (const item of Array.from(clipboardData.items)) {
			if (item.type.startsWith('image/')) {
				const file = item.getAsFile();
				if (file) imageFiles.push(file);
			}
		}

		// If no images found, let the paste proceed normally (for text)
		if (imageFiles.length === 0) return;

		// Prevent default paste behavior since we're handling an image
		e.preventDefault();

		const remainingSlots = maxImages - totalImageCount;
		let queuedCount = 0;

		for (const file of imageFiles) {
			if (queuedCount >= remainingSlots) {
				showToast(`Maximum ${maxImages} images allowed`, 'warning');
				break;
			}

			if (isFileTooLarge(file)) continue;

			const previewUrl = createTrackedObjectUrl(file);
			queuedCount++;

			cropQueue = [...cropQueue, { file, dataUrl: previewUrl, kind: 'additional', imageIndex }];
		}

		if (queuedCount > 0) {
			log.info(`Pasted ${queuedCount} image(s) as additional photos for image ${imageIndex}`);
		}
	}

	// ==========================================================================
	// CROP QUEUE - process one pending photo at a time through PhotoCropper
	// ==========================================================================

	/** Add the resolved (cropped or original) photo to the workflow */
	function commitQueuedImage(file: File, dataUrl: string) {
		const item = cropQueue[0];
		if (!item) return;

		if (item.kind === 'main') {
			workflow.addImage({
				file,
				dataUrl,
				separateItems: false,
				extraInstructions: '',
			});
			// New images are always prepended at index 0 - expand just that one
			// so the asset ID can be scanned immediately without an extra tap.
			expandedImages.clear();
			expandedImages.add(0);
		} else if (item.imageIndex !== undefined) {
			workflow.addAdditionalImages(item.imageIndex, [file], [dataUrl]);
		}

		cropQueue = cropQueue.slice(1);
	}

	function handleCropSave(croppedFile: File, croppedDataUrl: string) {
		const item = cropQueue[0];
		if (!item) return;

		// The cropped preview URL is created by PhotoCropper itself - track it
		// here so it gets cleaned up the same way as any other image URL.
		createdObjectUrls.add(croppedDataUrl);
		// The original (uncropped) preview URL is no longer needed.
		revokeObjectUrl(item.dataUrl);

		commitQueuedImage(croppedFile, croppedDataUrl);
	}

	function handleCropSkip() {
		const item = cropQueue[0];
		if (!item) return;

		// Cropping is optional - keep the original, uncropped photo.
		commitQueuedImage(item.file, item.dataUrl);
	}

	// ==========================================================================
	// IMAGE ACTIONS
	// ==========================================================================

	function toggleImageExpanded(index: number) {
		if (expandedImages.has(index)) {
			// Collapse if already expanded
			expandedImages.clear();
		} else {
			// Expand this one and collapse all others
			expandedImages.clear();
			expandedImages.add(index);
		}
	}

	function removeImage(index: number) {
		// Revoke object URLs before removing to free memory
		const imageToRemove = images[index];
		if (imageToRemove) {
			revokeObjectUrl(imageToRemove.dataUrl);
			// Also revoke any additional image URLs
			if (imageToRemove.additionalDataUrls) {
				for (const url of imageToRemove.additionalDataUrls) {
					revokeObjectUrl(url);
				}
			}
		}

		workflow.removeImage(index);
		// Update expanded indices: remove this index and shift higher indices down
		const updated = [...expandedImages]
			.filter((i) => i !== index)
			.map((i) => (i > index ? i - 1 : i));
		expandedImages.clear();
		updated.forEach((i) => expandedImages.add(i));
	}

	function updateImageOption(
		index: number,
		field: 'separateItems' | 'extraInstructions' | 'assetId' | 'assetIdMoveFrom',
		value: boolean | string | HolderRef | null
	) {
		workflow.updateImageOptions(index, { [field]: value });
	}

	function removeAdditionalImage(imageIndex: number, additionalIndex: number) {
		// Revoke object URL before removing to free memory
		const image = images[imageIndex];
		if (image?.additionalDataUrls?.[additionalIndex]) {
			revokeObjectUrl(image.additionalDataUrls[additionalIndex]);
		}

		workflow.removeAdditionalImage(imageIndex, additionalIndex);
	}

	// ==========================================================================
	// HELPERS
	// ==========================================================================

	function formatFileSize(bytes: number): string {
		if (bytes < 1024) return bytes + ' B';
		if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
		return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
	}

	function goBack() {
		resetLocationState();
		workflow.clearLocation();
		goto(resolve('/location'));
	}

	// ==========================================================================
	// ANALYSIS - delegate to workflow
	// ==========================================================================

	async function startAnalysis() {
		// Entry logging
		log.info('Analyze button clicked');

		// Prevent double-clicks
		if (isStartingAnalysis || isAnalyzing) {
			log.debug('Analysis already starting or in progress, ignoring click');
			return;
		}

		isStartingAnalysis = true;
		log.debug('Starting analysis flow...');

		try {
			// Check token validity before starting analysis
			log.debug('Checking authentication...');
			if (!hasToken()) {
				// Token missing - trigger re-auth modal
				log.warn('Auth check failed, marking session expired');
				markSessionExpired();
				return;
			}
			log.debug('Auth check passed');

			// Before workflow call
			log.info(`Starting workflow analysis for ${workflow.state.images.length} image(s)`);
			analysisAnimationComplete = false;
			// Collapse all expanded cards when analysis starts
			expandedImages.clear();
			// Scroll to top of app after analysis starts
			setTimeout(() => {
				window.scrollTo({ top: 0, behavior: 'smooth' });
			}, 100);
			await workflow.startAnalysis();
			log.debug('Workflow.startAnalysis() completed');
		} catch (error) {
			// Error logging
			log.error('Analysis failed with exception', error);
			throw error;
		} finally {
			isStartingAnalysis = false;
		}
	}

	function cancelAnalysis() {
		workflow.cancelAnalysis();
		// Reset the starting flag in case cancel happened during startup
		isStartingAnalysis = false;
	}
</script>

<svelte:head>
	<title>Capture Items - Homebox Companion</title>
</svelte:head>

<div class="animate-in pb-28">
	<StepIndicator currentStep={2} />

	<h2 class="mb-xs font-interface text-headline text-ink">Capture Items</h2>
	<p class="mb-section font-interface text-body text-ink-faded">
		Add photos and configure detection options
	</p>

	<!-- Current location display -->
	{#if locationPath}
		<div class="mb-md mt-sm flex items-center gap-sm font-interface text-label text-ink-faded">
			<!-- Back arrow button, vertically centered between the two lines -->
			<button
				type="button"
				class="flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-control border border-card-edge bg-oak-raised text-ink-faded transition-colors hover:border-ink-pencil hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink disabled:opacity-50"
				aria-label="Change location"
				onclick={goBack}
				disabled={isAnalyzing}
			>
				<ChevronLeft size={24} />
			</button>

			<!-- Location info -->
			<div class="flex flex-col gap-hairline">
				<div class="flex items-center gap-sm">
					<MapPin class="shrink-0" size={16} />
					<span>Items will be added to:</span>
				</div>
				<span class="pl-6 font-interface font-bold text-ink">{locationPath}</span>
				{#if parentItemName}
					<div class="flex items-center gap-sm pl-6">
						<span class="text-ink-faded">Inside:</span>
						<span class="font-record font-bold text-ink">{parentItemName}</span>
					</div>
				{/if}
			</div>
		</div>
	{/if}

	<!-- Analysis progress bar (above images for context) -->
	{#if progress && showAnalyzingUI}
		<div class="mb-lg">
			<AnalysisProgressBar
				current={progress.current}
				total={progress.total}
				message={status === 'reviewing' ? 'Analysis complete!' : progress.message || 'Analyzing...'}
				onComplete={handleAnalysisComplete}
			/>
		</div>
	{/if}

	<!-- Partial failure panel (when some images failed analysis) -->
	{#if status === 'partial_analysis'}
		<div
			class="mb-lg rounded-card border border-dashed border-ink-pencil bg-oak-raised p-lg"
			transition:slide={{ duration: 200 }}
		>
			<div class="mb-lg flex items-start gap-md">
				<!-- Warning icon -->
				<TriangleAlert class="mt-hairline shrink-0 text-ink" size={24} />

				<div class="flex-1">
					<h3 class="mb-xs font-interface text-body font-bold text-ink">
						Some Images Failed to Analyze
					</h3>
					<p class="mb-md font-interface text-label text-ink-faded">
						{failedImageCount} of {images.length} image(s) could not be processed. You can retry the failed
						images, continue with the successful ones, or remove the failed images.
					</p>

					<!-- Stats -->
					<div class="mb-lg flex flex-wrap gap-lg font-interface text-caption">
						<div class="flex items-center gap-[6px]">
							<div class="h-2 w-2 rounded-round bg-ok-green"></div>
							<span class="text-ink-faded">{succeededImageCount} succeeded</span>
						</div>
						<div class="flex items-center gap-[6px]">
							<div class="h-2 w-2 rounded-round bg-late-red"></div>
							<span class="text-ink-faded">{failedImageCount} failed</span>
						</div>
						<div class="flex items-center gap-[6px]">
							<div class="h-2 w-2 rounded-round bg-ink-faded"></div>
							<span class="text-ink-faded">{detectedItemCount} items detected</span>
						</div>
					</div>

					<!-- Action buttons -->
					<div class="flex flex-col gap-sm sm:flex-row">
						<Button
							variant="line"
							onclick={async () => {
								// Reset animation flag so progress bar works correctly
								analysisAnimationComplete = false;
								await workflow.retryFailedAnalysis();
							}}
							disabled={isStartingAnalysis}
						>
							<RefreshCw size={16} />
							<span>Retry Failed Images</span>
						</Button>
						<Button
							variant="primary"
							onclick={() => {
								workflow.continueWithSuccessful();
								goto(resolve('/review'));
							}}
							disabled={isStartingAnalysis}
						>
							<span>Continue with Successful</span>
							<ChevronRight size={16} />
						</Button>
						<Button
							variant="line"
							onclick={() => {
								workflow.removeFailedImages();
								goto(resolve('/review'));
							}}
							disabled={isStartingAnalysis}
						>
							<Trash2 size={16} />
							<span>Remove Failed</span>
						</Button>
					</div>
				</div>
			</div>
		</div>
	{/if}

	<!-- Image list with collapsible cards -->
	{#if images.length > 0}
		<div class="mb-lg space-y-md">
			<!-- Add more images buttons (above image cards) -->
			{#if totalImageCount < maxImages && !showAnalyzingUI}
				<div class="flex gap-md">
					<button
						type="button"
						class="group flex min-h-touch flex-1 items-center justify-center rounded-card border border-card-edge bg-card-stock py-section transition-colors hover:border-ink-pencil focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
						onclick={() => cameraInput.click()}
					>
						<div class="flex flex-col items-center gap-sm">
							<Camera class="text-ink-faded transition-colors group-hover:text-ink" size={40} />
							<span
								class="font-interface text-caption font-medium text-ink-faded transition-colors group-hover:text-ink"
								>Camera</span
							>
						</div>
					</button>
					<button
						type="button"
						class="group flex min-h-touch flex-1 items-center justify-center rounded-card border border-card-edge bg-card-stock py-section transition-colors hover:border-ink-pencil focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
						onclick={() => fileInput.click()}
					>
						<div class="flex flex-col items-center gap-sm">
							<Upload class="text-ink-faded transition-colors group-hover:text-ink" size={40} />
							<span
								class="font-interface text-caption font-medium text-ink-faded transition-colors group-hover:text-ink"
								>Upload</span
							>
						</div>
					</button>
				</div>
			{/if}

			{#each images as image, index (image.dataUrl)}
				<div
					class="overflow-hidden rounded-card border border-card-edge bg-card-stock text-ink shadow-card-lift transition-colors hover:border-ink-pencil"
				>
					<!-- Header (always visible) -->
					<div class="flex items-center gap-md p-md">
						<!-- Thumbnail -->
						<div class="relative h-16 w-16 flex-shrink-0 overflow-hidden rounded-tag bg-tab-ledge">
							<img
								src={image.dataUrl}
								alt="Captured {index + 1}"
								class="h-full w-full object-cover"
							/>
							<div
								class="absolute bottom-hairline right-hairline rounded-tag bg-oak/70 px-[6px] py-hairline font-interface text-caption font-medium text-ink"
							>
								{index + 1}
							</div>
						</div>

						<!-- Title, Image count and total size -->
						<div class="min-w-0 flex-1">
							<p class="font-record text-typed-entry text-ink">
								Item # {String(images.length - index).padStart(3, '0')}
							</p>
							<p class="font-interface text-caption text-ink-faded">
								Image Count: {1 + (image.additionalFiles?.length || 0)}
							</p>
							<p class="font-interface text-caption text-ink-faded">
								Total Size: {formatFileSize(
									image.file.size +
										(image.additionalFiles?.reduce((sum, f) => sum + f.size, 0) || 0)
								)}
							</p>
						</div>

						<!-- Action buttons / status -->
						<div class="flex items-center gap-xs">
							{#if showAnalyzingUI && imageStatuses[index]}
								<!-- Show status icon during analysis -->
								<StatusIcon status={imageStatuses[index]} size="sm" />
							{:else}
								<button
									type="button"
									class="min-h-touch min-w-touch rounded-control p-sm text-ink-faded transition-colors hover:bg-oak-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
									aria-label={expandedImages.has(index) ? 'Collapse options' : 'Expand options'}
									onclick={() => toggleImageExpanded(index)}
									disabled={isAnalyzing}
								>
									<ChevronDown
										class="transition-transform duration-200 {expandedImages.has(index)
											? 'rotate-180'
											: ''}"
										size={20}
									/>
								</button>
								<button
									type="button"
									class="min-h-touch min-w-touch rounded-control p-sm text-ink-faded transition-colors hover:bg-oak-raised hover:text-late-red focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
									aria-label="Remove image"
									onclick={() => removeImage(index)}
									disabled={isAnalyzing}
								>
									<X size={20} />
								</button>
							{/if}
						</div>
					</div>

					<!-- Expandable options -->
					{#if expandedImages.has(index)}
						<div
							class="mt-0 space-y-md border-t border-ruled-line px-md pb-md pt-0"
							transition:slide={{ duration: 200 }}
						>
							<!-- Separate into multiple items toggle -->
							<label class="flex min-h-touch cursor-pointer items-center gap-md pt-md">
								<div class="relative">
									<input
										type="checkbox"
										checked={image.separateItems}
										onchange={(e) =>
											updateImageOption(
												index,
												'separateItems',
												(e.target as HTMLInputElement).checked
											)}
										class="peer sr-only"
										disabled={isAnalyzing}
									/>
									<div
										class="h-6 w-10 rounded-round bg-tab-ledge transition-colors peer-checked:bg-brass-fill peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brass-ink"
									></div>
									<div
										class="absolute left-xs top-xs h-4 w-4 rounded-round bg-ink-faded transition-all peer-checked:translate-x-4 peer-checked:bg-on-brass"
									></div>
								</div>
								<span class="font-interface text-label text-ink">Separate into multiple items</span>
							</label>

							<!-- Asset ID section -->
							{#if !image.separateItems}
								<div>
									<div class="mb-sm flex items-center gap-hairline">
										<span class="font-interface text-label font-medium text-ink">Asset ID</span>
										<InfoTooltip
											text="Enter an asset ID manually or scan a pre-printed QR code. Leave blank for auto-assignment."
										/>
									</div>
									<AssetIdInput
										value={image.assetId ?? null}
										disabled={isAnalyzing}
										onChange={(value) => updateImageOption(index, 'assetId', value)}
										moveFrom={image.assetIdMoveFrom ?? null}
										onMoveFromChange={(holder) =>
											updateImageOption(index, 'assetIdMoveFrom', holder)}
										showLabel={false}
									/>
								</div>
							{/if}

							<!-- Description section -->
							<div>
								<div class="mb-sm flex items-center gap-hairline">
									<span class="font-interface text-label font-medium text-ink">Description</span>
									<InfoTooltip
										text="Describe the item(s) to help with identification. You can also paste images from your clipboard here."
									/>
								</div>
								<input
									type="text"
									placeholder="Optional: describe what's in this photo..."
									value={image.extraInstructions}
									oninput={(e) =>
										updateImageOption(
											index,
											'extraInstructions',
											(e.target as HTMLInputElement).value
										)}
									onpaste={(e) => handlePaste(index, e)}
									class="input flex-1 text-label"
									disabled={isAnalyzing}
								/>
							</div>

							<!-- Additional images for this item -->
							<input
								type="file"
								accept="image/jpeg,image/png,image/jpg,image/webp,image/heic,image/heif"
								multiple
								bind:this={additionalImageInputs[index]}
								onchange={(e) => handleAdditionalImageSelect(index, e)}
								class="hidden"
							/>
							<input
								type="file"
								accept="image/jpeg,image/png,image/jpg,image/webp,image/heic,image/heif"
								capture="environment"
								multiple
								bind:this={additionalCameraInputs[index]}
								onchange={(e) => handleAdditionalImageSelect(index, e)}
								class="hidden"
							/>

							<!-- Additional photos section -->
							<div class="border-t border-ruled-line pt-md">
								<div class="mb-sm flex items-center gap-hairline">
									<span class="font-interface text-label font-medium text-ink"
										>Additional photos</span
									>
									<InfoTooltip
										text="Add close-ups, labels, serial numbers, different angles, invoices, receipts, etc."
									/>
								</div>

								<!-- Buttons first -->
								<div class="mb-md flex gap-sm">
									<button
										type="button"
										class="flex min-h-touch flex-1 items-center justify-center gap-sm rounded-control border border-dashed border-ink-pencil px-md py-sm transition-colors hover:border-ink-faded hover:bg-oak-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
										onclick={() => additionalCameraInputs[index]?.click()}
										disabled={isAnalyzing}
									>
										<Camera class="text-ink-faded" size={16} />
										<span class="font-interface text-caption font-medium text-ink-faded"
											>Camera</span
										>
									</button>
									<button
										type="button"
										class="flex min-h-touch flex-1 items-center justify-center gap-sm rounded-control border border-dashed border-ink-pencil px-md py-sm transition-colors hover:border-ink-faded hover:bg-oak-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
										onclick={() => additionalImageInputs[index]?.click()}
										disabled={isAnalyzing}
									>
										<Upload class="text-ink-faded" size={16} />
										<span class="font-interface text-caption font-medium text-ink-faded"
											>Upload</span
										>
									</button>
								</div>

								{#if image.additionalDataUrls && image.additionalDataUrls.length > 0}
									<!-- Gallery below buttons -->
									<div class="mb-sm flex items-center gap-sm">
										<Image class="text-ink-faded" size={16} />
										<span class="font-interface text-label font-medium text-ink">
											{image.additionalDataUrls.length} additional photo{image.additionalDataUrls
												.length !== 1
												? 's'
												: ''}
										</span>
									</div>
									<div class="scrollbar-thin -mx-xs flex gap-sm overflow-x-auto px-xs pb-sm">
										{#each image.additionalDataUrls as additionalUrl (additionalUrl)}
											{@const additionalIndex = image.additionalDataUrls.indexOf(additionalUrl)}
											<div
												class="group relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-tag bg-tab-ledge"
											>
												<img
													src={additionalUrl}
													alt="Additional {additionalIndex + 1}"
													class="h-full w-full object-cover"
												/>
												<button
													type="button"
													class="absolute right-xs top-xs flex h-6 w-6 items-center justify-center rounded-round bg-oak/70 opacity-0 transition-all after:absolute after:-inset-[10px] after:content-[''] hover:bg-late-red focus-visible:opacity-100 group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100"
													aria-label="Remove additional image"
													onclick={() => removeAdditionalImage(index, additionalIndex)}
													disabled={isAnalyzing}
												>
													<X class="text-ink" size={14} />
												</button>
												<div
													class="absolute bottom-xs left-xs rounded-tag bg-oak/70 px-[6px] py-hairline font-interface text-caption font-medium text-ink"
												>
													{additionalIndex + 1}
												</div>
											</div>
										{/each}
									</div>
								{/if}
							</div>
						</div>
					{/if}
				</div>
			{/each}
		</div>
	{:else}
		<!-- Enhanced empty state -->
		<div class="mb-section flex flex-col items-center px-lg py-isolate">
			<!-- Capture buttons -->
			<div class="mb-section flex gap-lg">
				<button
					type="button"
					class="group flex aspect-square w-28 items-center justify-center rounded-card border border-card-edge bg-card-stock transition-colors hover:border-ink-pencil focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
					onclick={() => cameraInput.click()}
				>
					<div class="flex flex-col items-center gap-sm">
						<Camera class="text-ink-faded transition-colors group-hover:text-ink" size={40} />
						<span
							class="font-interface text-caption font-medium text-ink-faded transition-colors group-hover:text-ink"
							>Camera</span
						>
					</div>
				</button>
				<button
					type="button"
					class="group flex aspect-square w-28 items-center justify-center rounded-card border border-card-edge bg-card-stock transition-colors hover:border-ink-pencil focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
					onclick={() => fileInput.click()}
				>
					<div class="flex flex-col items-center gap-sm">
						<Upload class="text-ink-faded transition-colors group-hover:text-ink" size={40} />
						<span
							class="font-interface text-caption font-medium text-ink-faded transition-colors group-hover:text-ink"
							>Upload</span
						>
					</div>
				</button>
			</div>

			<h3 class="mb-sm text-center font-interface text-card-name text-ink">Capture your items</h3>
			<p class="mb-lg max-w-xs text-center font-interface text-body text-ink-faded">
				Take photos or upload images of items you want to add to your inventory
			</p>

			<p class="font-interface text-caption tabular-nums text-ink-faded">
				{totalImageCount} / {maxImages} images &middot; {maxFileSizeMb}MB per file
			</p>
		</div>
	{/if}

	<!-- Hidden file inputs -->
	<input
		type="file"
		accept="image/jpeg,image/png,image/jpg,image/webp,image/heic,image/heif"
		multiple
		bind:this={fileInput}
		onchange={handleFileSelect}
		class="hidden"
	/>
	<input
		type="file"
		accept="image/jpeg,image/png,image/jpg,image/webp,image/heic,image/heif"
		capture="environment"
		bind:this={cameraInput}
		onchange={handleFileSelect}
		class="hidden"
	/>
</div>

{#if activeCrop}
	<PhotoCropper
		file={activeCrop.file}
		dataUrl={activeCrop.dataUrl}
		onSave={handleCropSave}
		onCancel={handleCropSkip}
	/>
{/if}

<!-- Sticky Analyze button at bottom - above navigation bar -->
<div
	class="bottom-nav-offset fixed left-0 right-0 z-40 border-t border-card-edge bg-oak-raised p-lg"
>
	<AppContainer>
		{#if showAnalyzingUI && isAnalyzing}
			<Button variant="line" full onclick={cancelAnalysis}>
				<X size={20} />
				<span>Cancel Analysis</span>
			</Button>
		{:else if !showAnalyzingUI}
			<Button
				variant="primary"
				full
				disabled={images.length === 0 || isStartingAnalysis}
				onclick={startAnalysis}
			>
				{#if isStartingAnalysis}
					<span>Starting...</span>
				{:else}
					<span>Analyze with AI</span>
				{/if}
				<Lightbulb size={20} />
			</Button>
			{#if images.length === 0}
				<p class="mt-sm text-center font-interface text-caption text-ink-faded">
					Add photos to continue
				</p>
			{/if}
		{/if}
	</AppContainer>
</div>
