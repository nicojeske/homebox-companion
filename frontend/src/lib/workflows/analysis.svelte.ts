/**
 * AnalysisService - Handles AI detection and analysis operations
 *
 * Responsibilities:
 * - Running AI detection on images
 * - Managing analysis progress
 * - Cancellation support
 * - Default tag loading
 */

import { vision, fieldPreferences } from '$lib/api/index';
import { tagStore } from '$lib/stores/tags.svelte';
import { showToast } from '$lib/stores/ui.svelte';
import { workflowLogger as log } from '$lib/utils/logger';
import type { CapturedImage, ReviewItem, Progress, ImageAnalysisStatus } from '$lib/types';

// =============================================================================
// CONCURRENCY CONTROL
// =============================================================================

/**
 * Maximum concurrent API requests to prevent overwhelming browser/server.
 * - Browser HTTP/2 multiplexing allows many requests over fewer connections
 * - Backend rate limiter handles 400 req/min with burst capacity
 * - 30 concurrent keeps UI responsive while maximizing throughput
 */
const MAX_CONCURRENT_REQUESTS = 30;

/**
 * Process items with limited concurrency using a worker pool pattern.
 *
 * Creates N worker "threads" that pull items from a shared queue.
 * Safe in JavaScript because index increment is synchronous before each await.
 *
 * @param items - Array of items to process
 * @param processor - Async function to process each item (may throw to abort all)
 * @param concurrency - Maximum concurrent operations
 * @returns Array of results in original order
 * @throws If any processor throws (other workers will complete their current task)
 */
async function mapWithConcurrency<T, R>(
	items: T[],
	processor: (item: T, index: number) => Promise<R>,
	concurrency: number
): Promise<R[]> {
	const results: R[] = new Array(items.length);
	let nextIndex = 0;

	async function worker(): Promise<void> {
		// Each iteration: grab next index synchronously, then await processing
		// This is safe because nextIndex++ completes before any await yields
		while (nextIndex < items.length) {
			const index = nextIndex++;
			results[index] = await processor(items[index], index);
		}
	}

	// Start worker pool (capped at item count for small batches)
	const workerCount = Math.min(concurrency, items.length);
	const workers = Array.from({ length: workerCount }, () => worker());

	await Promise.all(workers);
	return results;
}

// =============================================================================
// TYPES
// =============================================================================

export interface AnalysisResult {
	success: boolean;
	items: ReviewItem[];
	error?: string;
	/** Number of images that failed to process */
	failedCount: number;
}

// =============================================================================
// ANALYSIS SERVICE CLASS
// =============================================================================

export class AnalysisService {
	/** Progress of current analysis operation */
	progress = $state<Progress | null>(null);

	/** Per-image analysis status for UI feedback */
	imageStatuses = $state<Record<number, ImageAnalysisStatus>>({});

	/** Abort controller for cancellable operations */
	private abortController: AbortController | null = null;

	/** Cache for default tag (loaded once per session) */
	private defaultTagId: string | null = null;
	private defaultTagLoaded = false;

	// =========================================================================
	// ANALYSIS OPERATIONS
	// =========================================================================

	/** Load default tag ID if not already loaded */
	async loadDefaultTag(): Promise<void> {
		if (this.defaultTagLoaded) return;
		try {
			const prefs = await fieldPreferences.get();
			this.defaultTagId = prefs.default_tag_id;
			this.defaultTagLoaded = true; // Only mark as loaded on success
		} catch {
			// Silently ignore - will retry on next analysis
		}
	}

	/**
	 * Shared image processing logic used by both analyze() and analyzeSubset().
	 * Processes images with concurrency control and returns detected items.
	 *
	 * @param images - Images to process
	 * @param indexMapper - Function to map subset index to original index (identity for full analysis)
	 * @returns Detected items with proper source indices
	 */
	private async processImages(
		images: CapturedImage[],
		indexMapper: (subsetIndex: number) => number = (i) => i
	): Promise<AnalysisResult> {
		const allDetectedItems: ReviewItem[] = [];
		let completedCount = 0;
		const signal = this.abortController?.signal;

		// Process images with limited concurrency to prevent overwhelming browser/server
		log.debug(
			`Processing ${images.length} images with max ${MAX_CONCURRENT_REQUESTS} concurrent requests`
		);

		const results = await mapWithConcurrency(
			images,
			async (image, subsetIndex) => {
				const originalIndex = indexMapper(subsetIndex);

				// Check if cancelled before starting
				if (signal?.aborted) {
					throw new DOMException('Aborted', 'AbortError');
				}

				// Mark this image as analyzing
				this.imageStatuses = { ...this.imageStatuses, [originalIndex]: 'analyzing' };

				try {
					log.debug(
						`Starting detection for image ${originalIndex + 1}: file="${image.file.name}", size=${image.file.size} bytes`
					);
					log.debug(
						`Image ${originalIndex + 1} options: separateItems=${image.separateItems}, additionalImages=${image.additionalFiles?.length ?? 0}`
					);

					const response = await vision.detect(image.file, {
						singleItem: !image.separateItems,
						extraInstructions: image.extraInstructions || undefined,
						extractExtendedFields: true,
						additionalImages: image.additionalFiles,
						signal,
					});

					log.debug(
						`Detection complete for image ${originalIndex + 1}, found ${response.items.length} item(s)`
					);

					completedCount++;
					this.progress = {
						current: completedCount,
						total: images.length,
						message: images.length === 1 ? 'Analyzing item...' : 'Analyzing items...',
					};

					// Mark this image as success
					this.imageStatuses = { ...this.imageStatuses, [originalIndex]: 'success' };

					return {
						success: true as const,
						imageIndex: originalIndex,
						image,
						items: response.items,
						compressedImages: response.compressed_images || [],
					};
				} catch (error) {
					// Re-throw abort errors to be handled at the top level
					if (error instanceof Error && error.name === 'AbortError') {
						log.debug(`Analysis aborted for image ${originalIndex + 1}`);
						throw error;
					}

					completedCount++;
					this.progress = {
						current: completedCount,
						total: images.length,
						message: images.length === 1 ? 'Analyzing item...' : 'Analyzing items...',
					};

					// Mark this image as failed
					this.imageStatuses = { ...this.imageStatuses, [originalIndex]: 'failed' };

					log.error(`Failed to analyze image ${originalIndex + 1}`, error);
					return {
						success: false as const,
						imageIndex: originalIndex,
						image,
						error: error instanceof Error ? error.message : 'Unknown error',
					};
				}
			},
			MAX_CONCURRENT_REQUESTS
		);

		log.debug(`All detections complete. Processing ${results.length} result(s)...`);

		// Check if cancelled
		if (this.abortController?.signal.aborted) {
			log.debug('Analysis was cancelled, exiting');
			return { success: false, items: [], error: 'Analysis cancelled', failedCount: 0 };
		}

		// Ensure tags are loaded before validation (best effort - not critical for analysis success)
		try {
			await tagStore.fetchTags();
		} catch (error) {
			log.warn('Failed to fetch tags for default tag validation:', error);
			// Continue without default tag validation - analysis results are still valid
		}

		// Validate default tag exists in current Homebox instance
		const currentTags = tagStore.tags;
		const validDefaultTagId =
			this.defaultTagId && currentTags.some((t) => t.id === this.defaultTagId)
				? this.defaultTagId
				: null;

		// Process results
		for (const result of results) {
			if (result.success) {
				// Get compressed images for this result
				const compressedImages = result.compressedImages || [];

				// First compressed image is the primary, rest are additional
				const primaryCompressed = compressedImages[0];
				const additionalCompressed = compressedImages.slice(1);

				for (const [itemIndex, item] of result.items.entries()) {
					// Add default tag if configured and valid - keep a separate baseline
					// of what the AI actually chose, before the default tag is mixed in
					const aiTagIds = item.tag_ids ?? [];
					let tagIds = aiTagIds;
					if (validDefaultTagId && !tagIds.includes(validDefaultTagId)) {
						tagIds = [...tagIds, validDefaultTagId];
					}

					// Convert compressed images to data URLs
					const compressedDataUrl = primaryCompressed
						? `data:${primaryCompressed.mime_type};base64,${primaryCompressed.data}`
						: undefined;

					const compressedAdditionalDataUrls = additionalCompressed.map(
						(img) => `data:${img.mime_type};base64,${img.data}`
					);

					allDetectedItems.push({
						...item,
						tag_ids: tagIds,
						ai_tag_ids: aiTagIds,
						sourceImageIndex: result.imageIndex,
						originalFile: result.image.file,
						additionalImages: result.image.additionalFiles || [],
						compressedDataUrl,
						compressedAdditionalDataUrls:
							compressedAdditionalDataUrls.length > 0 ? compressedAdditionalDataUrls : undefined,
						// A per-image asset ID applies only to the first item detected from
						// that image - if the AI split the photo into more than one item, the
						// rest need their own tag (see the warning toast below).
						asset_id: itemIndex === 0 ? (result.image.assetId ?? undefined) : undefined,
						asset_id_move_from:
							itemIndex === 0 && result.image.assetId
								? (result.image.assetIdMoveFrom ?? null)
								: null,
					});
				}

				// Warn (rather than silently drop) when a photo tagged with an asset ID
				// turned out to contain more than one item - the ID above only landed on
				// the first one.
				if (result.image.assetId && result.items.length > 1) {
					const firstName = result.items[0]?.name || 'the first item';
					const remaining = result.items.length - 1;
					const noun = remaining === 1 ? 'item' : 'items';
					const verb = remaining === 1 ? 'needs' : 'need';
					const possessive = remaining === 1 ? 'its' : 'their';
					showToast(
						`Asset ID ${result.image.assetId} applied to "${firstName}" - ${remaining} other ${noun} detected in that photo ${verb} ${possessive} own asset ID.`,
						'warning'
					);
				}
			}
		}

		// Handle results
		const failedCount = results.filter((r) => !r.success).length;

		if (failedCount === results.length) {
			return {
				success: false,
				items: [],
				error: 'All images failed to analyze. Please try again.',
				failedCount,
			};
		}

		if (allDetectedItems.length === 0) {
			return {
				success: false,
				items: [],
				error: 'No items detected in the images',
				failedCount,
			};
		}

		// Success
		log.debug(`Analysis complete! Detected ${allDetectedItems.length} item(s)`);
		return {
			success: true,
			items: allDetectedItems,
			failedCount,
		};
	}

	/**
	 * Analyze images and detect items using AI
	 * @param images - Array of captured images to analyze
	 * @returns Analysis result with detected items
	 */
	async analyze(images: CapturedImage[]): Promise<AnalysisResult> {
		if (images.length === 0) {
			return { success: false, items: [], error: 'No images to analyze', failedCount: 0 };
		}

		// Prevent starting a new analysis if one is in progress
		if (this.abortController) {
			log.warn('Analysis already in progress, ignoring duplicate request');
			return { success: false, items: [], error: 'Analysis already in progress', failedCount: 0 };
		}

		log.debug(`Starting analysis for ${images.length} image(s)`);

		// Initialize analysis state
		this.abortController = new AbortController();
		this.progress = {
			current: 0,
			total: images.length,
			message: 'Loading preferences...',
		};

		// Initialize all images as pending
		const initialStatuses: Record<number, ImageAnalysisStatus> = {};
		for (let i = 0; i < images.length; i++) {
			initialStatuses[i] = 'pending';
		}
		this.imageStatuses = initialStatuses;

		try {
			// Load default tag first
			await this.loadDefaultTag();

			// Update progress message
			this.progress = {
				current: 0,
				total: images.length,
				message: images.length === 1 ? 'Analyzing item...' : 'Analyzing items...',
			};

			// Process all images (identity mapping: index -> index)
			return await this.processImages(images);
		} catch (error) {
			// Don't set error if cancelled
			if (
				this.abortController?.signal.aborted ||
				(error instanceof Error && error.name === 'AbortError')
			) {
				log.debug('Analysis cancelled by user');
				return { success: false, items: [], error: 'Analysis cancelled', failedCount: 0 };
			}

			log.error('Analysis failed', error);
			return {
				success: false,
				items: [],
				error: error instanceof Error ? error.message : 'Analysis failed',
				failedCount: 0,
			};
		} finally {
			this.abortController = null;
		}
	}

	/** Cancel ongoing analysis */
	cancel(): void {
		if (this.abortController) {
			this.abortController.abort();
			this.abortController = null;
		}
	}

	/** Clear progress state */
	clearProgress(): void {
		this.progress = null;
		this.imageStatuses = {};
	}

	/**
	 * Retry analysis for failed images only
	 * @param images - All captured images
	 * @param existingItems - Items already detected successfully
	 * @returns Combined result with both existing and newly detected items
	 */
	async retryFailed(images: CapturedImage[], existingItems: ReviewItem[]): Promise<AnalysisResult> {
		const failedIndices = this.getFailedIndices();

		if (failedIndices.length === 0) {
			log.debug('No failed images to retry');
			return {
				success: true,
				items: existingItems,
				failedCount: 0,
			};
		}

		log.info(`Retrying analysis for ${failedIndices.length} failed image(s)`);

		// Analyze only failed images
		const failedImages = failedIndices.map((idx) => images[idx]);
		const result = await this.analyzeSubset(failedImages, failedIndices);

		// Merge with existing items
		const allItems = [...existingItems, ...result.items];

		return {
			success: result.success || allItems.length > 0,
			items: allItems,
			error: result.error,
			failedCount: result.failedCount,
		};
	}

	/**
	 * Analyze a subset of images (used for retrying failed images)
	 * @param images - Subset of images to analyze
	 * @param originalIndices - Original indices in the full image array
	 * @returns Analysis result with items mapped to original indices
	 */
	private async analyzeSubset(
		images: CapturedImage[],
		originalIndices: number[]
	): Promise<AnalysisResult> {
		if (images.length === 0) {
			return { success: false, items: [], error: 'No images to analyze', failedCount: 0 };
		}

		// Prevent starting a new analysis if one is in progress
		if (this.abortController) {
			log.warn('Analysis already in progress, ignoring duplicate request');
			return { success: false, items: [], error: 'Analysis already in progress', failedCount: 0 };
		}

		log.debug(`Starting subset analysis for ${images.length} image(s)`);

		// Initialize analysis state
		this.abortController = new AbortController();
		this.progress = {
			current: 0,
			total: images.length,
			message: 'Loading preferences...',
		};

		// Reset statuses for images being retried
		const updatedStatuses = { ...this.imageStatuses };
		for (const idx of originalIndices) {
			updatedStatuses[idx] = 'pending';
		}
		this.imageStatuses = updatedStatuses;

		try {
			// Load default tag first
			await this.loadDefaultTag();

			// Update progress message
			this.progress = {
				current: 0,
				total: images.length,
				message: images.length === 1 ? 'Analyzing item...' : 'Analyzing items...',
			};

			// Process subset with index mapping (subsetIndex -> originalIndex)
			return await this.processImages(images, (subsetIndex) => originalIndices[subsetIndex]);
		} catch (error) {
			// Don't set error if cancelled
			if (
				this.abortController?.signal.aborted ||
				(error instanceof Error && error.name === 'AbortError')
			) {
				log.debug('Analysis cancelled by user');
				return { success: false, items: [], error: 'Analysis cancelled', failedCount: 0 };
			}

			log.error('Analysis failed', error);
			return {
				success: false,
				items: [],
				error: error instanceof Error ? error.message : 'Analysis failed',
				failedCount: 0,
			};
		} finally {
			this.abortController = null;
		}
	}

	// =========================================================================
	// GETTERS
	// =========================================================================

	/** Check if analysis is in progress */
	get isAnalyzing(): boolean {
		return this.abortController !== null;
	}

	/** Get indices of images that failed analysis */
	getFailedIndices(): number[] {
		const failedIndices: number[] = [];
		for (const [indexStr, status] of Object.entries(this.imageStatuses)) {
			if (status === 'failed') {
				failedIndices.push(parseInt(indexStr, 10));
			}
		}
		return failedIndices.sort((a, b) => a - b);
	}

	/** Check if there are any failed images */
	hasFailedImages(): boolean {
		return Object.values(this.imageStatuses).some((status) => status === 'failed');
	}

	/** Get count of failed images */
	get failedCount(): number {
		return Object.values(this.imageStatuses).filter((status) => status === 'failed').length;
	}
}
