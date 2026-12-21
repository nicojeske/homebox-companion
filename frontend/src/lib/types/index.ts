/**
 * Consolidated type definitions for Homebox Companion
 *
 * This file contains all shared types organized by domain:
 * - Domain models (Location, Tag, Item)
 * - API types (requests/responses)
 * - Workflow types (scan workflow state)
 */

import type { HolderRef } from '$lib/api/entities';
import type { GoneReason } from '$lib/utils/goneForm';

// =============================================================================
// DOMAIN MODELS
// =============================================================================

/** Homebox group (collection) - the multi-tenancy unit */
export interface Group {
	id: string;
	name: string;
	currency: string;
	createdAt?: string;
	updatedAt?: string;
}

/** Location in Homebox hierarchy */
export interface Location {
	id: string;
	name: string;
	description?: string;
	itemCount?: number;
	children?: Location[];
}

/** Location tree node (always has children array) */
export interface LocationTreeNode extends Location {
	children: Location[];
}

/** Tag for categorizing items */
export interface Tag {
	id: string;
	name: string;
	description?: string;
	color?: string;
}

/** Item summary for selection/listing (lightweight) */
export interface ItemSummary {
	id: string;
	name: string;
	quantity: number;
	thumbnailId?: string | null;
}

/** Core item fields shared across all item types */
export interface ItemCore {
	name: string;
	quantity: number;
	description?: string | null;
	tag_ids?: string[] | null;
}

/** Extended item fields (manufacturer, model, etc.) */
export interface ItemExtended {
	manufacturer?: string | null;
	model_number?: string | null;
	serial_number?: string | null;
	purchase_price?: number | null;
	purchase_from?: string | null;
	notes?: string | null;
	/** Custom asset ID (for pre-printed QR codes) */
	asset_id?: string | null;
}

/** Complete item with all fields */
export interface Item extends ItemCore, ItemExtended {
	id?: string;
	location_id?: string | null;
}

// =============================================================================
// WORKFLOW TYPES - Scan Flow
// =============================================================================

/** Image captured for analysis */
export interface CapturedImage {
	file: File;
	/**
	 * URL for displaying preview thumbnail in UI.
	 * This is typically an Object URL (blob:...) for memory efficiency.
	 * Object URLs are much smaller than base64 data URLs since they
	 * reference the existing File blob instead of duplicating it.
	 * Note: This is NOT used for submission - we use compressedDataUrl or originalFile instead.
	 */
	dataUrl: string;
	/** If true, AI should detect multiple items in this image */
	separateItems: boolean;
	/** Optional instructions for AI about this image */
	extraInstructions: string;
	/** Additional images showing the same item from different angles */
	additionalFiles?: File[];
	/** Object URLs for displaying additional image previews in UI */
	additionalDataUrls?: string[];
	/** Custom asset ID from pre-printed QR codes */
	assetId?: string | null;
	/**
	 * Move tag here, deferred (spec #39): the item or location that holds `assetId` now and
	 * gives it up when the item is created. Nothing is written before that.
	 */
	assetIdMoveFrom?: HolderRef | null;
}

/** Thumbnail editor transform state */
export interface ThumbnailTransform {
	scale: number;
	rotation: number;
	offsetX: number;
	offsetY: number;
	sourceImageIndex: number;
	dataUrl: string | null;
}

/** Item detected by AI, ready for review */
export interface ReviewItem extends ItemCore, ItemExtended {
	/**
	 * Stable identity for this review item, independent of its position in
	 * `detectedItems`/`confirmedItems` (both of which get re-indexed by image
	 * removal, editing a confirmed item, etc.). Optional here because it's
	 * assigned centrally by `ReviewService.setDetectedItems` (only when
	 * absent, so recovered items keep their original key) rather than at each
	 * construction site - by the time an item reaches review it is always set.
	 * Used to make re-confirming an item (e.g. after navigating Back) an
	 * update rather than a duplicate append.
	 */
	reviewKey?: string;
	/** Index of the source image in capturedImages array */
	sourceImageIndex: number;
	/** Additional images for this specific item */
	additionalImages?: File[];
	/** Reference to original file for attachment upload */
	originalFile?: File;
	/** Custom cropped thumbnail data URL */
	customThumbnail?: string;
	/** Thumbnail editor transform state for restoring edits */
	thumbnailTransform?: ThumbnailTransform;
	/** Compressed image data URL for Homebox upload (replaces originalFile after analysis) */
	compressedDataUrl?: string;
	/** Compressed additional images for Homebox upload */
	compressedAdditionalDataUrls?: string[];
	/** Custom field values extracted by AI (display name → text value) */
	custom_fields?: Record<string, string> | null;
	/** Duplicate match info if serial matches an existing item */
	duplicate_match?: DuplicateMatch | null;
	/** AI-suggested new tag names (not yet in Homebox) */
	suggested_tags?: string[] | null;
	/**
	 * Baseline of existing-tag IDs the AI actually chose at detection time
	 * (before any configured default tag or user edits were applied). Used
	 * to highlight AI-chosen tags distinctly from manually added ones.
	 */
	ai_tag_ids?: string[] | null;
	/**
	 * Move tag here, deferred (spec #39): the holder `asset_id` is taken from when the item is
	 * created (the item is created without it, then the number moves onto it).
	 */
	asset_id_move_from?: HolderRef | null;
}

/** Item confirmed by user, ready for submission */
export interface ConfirmedItem extends ReviewItem {
	confirmed: true;
}

/** Status of the scan workflow */
export type ScanStatus =
	| 'idle' // No active scan
	| 'location' // Selecting location
	| 'capturing' // Adding/configuring images
	| 'analyzing' // AI processing (async)
	| 'partial_analysis' // Analysis complete with some failures
	| 'reviewing' // Editing detected items
	| 'confirming' // Summary before submit
	| 'submitting' // Creating items in Homebox
	| 'complete'; // Success

/** Status of individual item submission */
export type ItemSubmissionStatus =
	| 'pending'
	| 'creating'
	| 'success'
	| 'partial_success'
	| 'failed';

/** Status of individual image analysis */
export type ImageAnalysisStatus = 'pending' | 'analyzing' | 'success' | 'failed';

/** Progress for async operations */
export interface Progress {
	current: number;
	total: number;
	message?: string;
}

/** Result of the last successful submission (for success page display) */
export interface SubmissionResult {
	itemCount: number;
	photoCount: number;
	tagCount: number;
	itemNames: string[];
	locationName: string;
	locationId: string;
	/** Created items with ID, name, thumbnail, and tags (for success screen modals) */
	createdItems: Array<{ id: string; name: string; thumbnail?: string; tag_ids?: string[] }>;
}

/** Complete scan workflow state */
export interface ScanState {
	status: ScanStatus;
	// Location
	locationId: string | null;
	locationName: string | null;
	locationPath: string | null;
	// Parent Item (for sub-item relationships)
	parentItemId: string | null;
	parentItemName: string | null;
	// Capture
	images: CapturedImage[];
	// Analysis
	analysisProgress: Progress | null;
	/** Per-image analysis status for UI feedback */
	imageStatuses: Record<number, ImageAnalysisStatus>;
	// Review
	detectedItems: ReviewItem[];
	currentReviewIndex: number;
	/** Whether there's a previous item to navigate back to during review */
	hasPrevious: boolean;
	// Confirmation
	confirmedItems: ConfirmedItem[];
	// Submission
	submissionProgress: Progress | null;
	/** Per-item submission status for UI feedback */
	itemStatuses: Record<number, ItemSubmissionStatus>;
	/** Result of last successful submission (preserved for success page) */
	lastSubmissionResult: SubmissionResult | null;
	/** Error messages from the last submission attempt (for displaying specific failure reasons) */
	submissionErrors: string[];
	// Error handling
	error: string | null;
}

// =============================================================================
// API TYPES - Requests
// =============================================================================

/** Request to create a location */
export interface LocationCreateRequest {
	name: string;
	description?: string;
	parent_id?: string | null;
}

/** Request to update a location */
export interface LocationUpdateRequest {
	name: string;
	description?: string;
	parent_id?: string | null;
}

/** Request to create items in batch */
export interface BatchCreateRequest {
	items: ItemInput[];
	location_id?: string | null;
}

/** Item input for creation (with location) */
export interface ItemInput extends ItemCore, ItemExtended {
	location_id?: string | null;
	parent_id?: string | null;
	insured?: boolean;
	/** Custom field values (display name → text value) */
	custom_fields?: Record<string, string> | null;
}

/** Item for merge operations */
export interface MergeItem extends ItemCore, ItemExtended {}

// =============================================================================
// API TYPES - Responses
// =============================================================================

/** Compressed image from backend */
export interface CompressedImage {
	data: string; // Base64-encoded image
	mime_type: string;
}

/** Response from item detection */
export interface DetectionResponse {
	items: DetectedItem[];
	message: string;
	compressed_images: CompressedImage[];
}

/** Detected item from AI (same as ItemCore + ItemExtended) */
export interface DetectedItem extends ItemCore, ItemExtended {
	/** Custom field values extracted by AI (display name → text value) */
	custom_fields?: Record<string, string> | null;
	/** Duplicate match info if serial matches an existing item */
	duplicate_match?: DuplicateMatch | null;
}

/** Details of an existing item that matches a detected item's serial number */
export interface DuplicateMatch {
	item_id: string;
	item_name: string;
	serial_number: string;
	location_name: string | null;
}

/** Response from advanced analysis */
export interface AdvancedItemDetails {
	name?: string | null;
	description?: string | null;
	serial_number?: string | null;
	model_number?: string | null;
	manufacturer?: string | null;
	purchase_price?: number | null;
	notes?: string | null;
	tag_ids?: string[] | null;
}

/** Minimal location reference embedded in an item search result */
export interface ItemLocationRef {
	id: string;
	name: string;
}

/** Minimal tag reference embedded in an item search result */
export interface ItemTagRef {
	id: string;
	name: string;
}

/** Item projection returned by the browse/search endpoint (GET /items) */
export interface ItemSearchResult {
	id: string;
	name: string;
	description?: string | null;
	quantity: number;
	assetId?: string | null;
	thumbnailId?: string | null;
	location?: ItemLocationRef | null;
	tags: ItemTagRef[];
	updatedAt?: string | null;
}

/** Paginated envelope returned by GET /items */
export interface ItemListResponse {
	items: ItemSearchResult[];
	page: number;
	pageSize: number;
	total: number;
}

/** The item's parent (a location, or another item), with a flag for which */
export interface ItemParentRef {
	id: string;
	name: string;
	isLocation: boolean;
}

/** A custom field value on an item, as returned by GET /items/{id} */
export interface ItemFieldValue {
	name: string;
	type: string;
	textValue: string | null;
}

/** An attachment (image/document) on an item, for the detail-page gallery */
export interface ItemAttachmentRef {
	id: string;
	title: string;
	type: string;
	primary: boolean;
	mimeType: string | null;
	createdAt: string | null;
}

/** One ancestor location in the item's breadcrumb path */
export interface ItemPathSegment {
	id: string;
	name: string;
}

/** One entry in Home's Recently added drawer (GET /items/recent) */
export interface RecentItem {
	id: string;
	name: string;
	/** The call number */
	assetId: string | null;
	/** Primary photo's attachment id; null when the item has no photo */
	thumbnailId: string | null;
	/** Location from the top-level room down; empty when the item has none */
	path: ItemPathSegment[];
}

/** Envelope returned by GET /items/recent: at most 8 items, newest created first */
export interface RecentItemsResponse {
	items: RecentItem[];
}

/** Full item projection returned by GET /items/{id} (the detail/edit page) */
export interface ItemDetail {
	id: string;
	name: string;
	description: string | null;
	quantity: number;
	assetId: string | null;
	insured: boolean;
	archived: boolean;
	manufacturer: string | null;
	modelNumber: string | null;
	serialNumber: string | null;
	purchasePrice: number | null;
	purchaseFrom: string | null;
	notes: string | null;
	parent: ItemParentRef | null;
	tags: ItemTagRef[];
	fields: ItemFieldValue[];
	attachments: ItemAttachmentRef[];
	thumbnailId: string | null;
	path: ItemPathSegment[];
	createdAt: string | null;
	updatedAt: string | null;
	/** Lent out (and later Gone), read for the device's date (spec #40). */
	state: ItemState;
}

/** A loan (`server/schemas/item_state.py` LoanState); dates are `YYYY-MM-DD`. */
export interface LoanState {
	lentTo: string;
	lentSince: string | null;
	dueBack: string | null;
	/** Due back is before today; the due day itself is not overdue. */
	overdue: boolean;
	dueToday: boolean;
	daysOverdue: number;
}

/** Why an item is Gone (the `Gone reason` custom field); the list is `GONE_REASONS`. */
export type { GoneReason };

/**
 * Gone (`server/schemas/item_state.py` GoneState): the item is archived in Homebox. `reason`
 * null = reason not recorded (archived in Homebox's UI). For Sold, `buyer` / `price` are
 * Homebox's sold fields.
 */
export interface GoneState {
	reason: GoneReason | null;
	date: string | null;
	buyer?: string | null;
	price?: number | null;
}

/** Where an item stands: at home, lent out (`loan`) or gone (`gone`; archived wins over a loan). */
export interface ItemState {
	status: 'home' | 'lent' | 'gone';
	loan: LoanState | null;
	gone?: GoneState | null;
}

/** Response from merge operation */
export interface MergedItemResponse {
	name: string;
	quantity: number;
	description?: string | null;
	tag_ids?: string[] | null;
}

/** Response from correction operation */
export interface CorrectionResponse {
	items: DetectedItem[];
	message: string;
}

/** Item successfully created in Homebox (returned from backend) */
export interface CreatedItem {
	id: string;
	name: string;
	quantity: number;
	description?: string | null;
	/** Location object with id and name */
	location?: {
		id: string;
		name?: string;
	} | null;
	/** Tags array with id and name */
	tags?: Array<{
		id: string;
		name?: string;
	}>;
	// Extended fields (may be present after update)
	manufacturer?: string | null;
	modelNumber?: string | null;
	serialNumber?: string | null;
	purchasePrice?: number | null;
	purchaseFrom?: string | null;
	notes?: string | null;
	insured?: boolean;
}

/** Response from batch item creation */
export interface BatchCreateResponse {
	/** Successfully created items */
	created: CreatedItem[];
	/** Error messages for items that failed to create */
	errors: string[];
	/** Summary message (e.g., "Created 2 items, 1 failed") */
	message: string;
}

// =============================================================================
// SEARCH (spec #41: GET /api/search through the companion's own index)
// =============================================================================

/** Where the search index stands (`server/schemas/search.py` SearchIndexStatus). */
export interface SearchIndexStatus {
	/** The first build runs: results come from what is indexed so far. */
	building: boolean;
	/** Any refresh runs. */
	refreshing: boolean;
	indexed: number;
	total: number;
	/** When the last refresh finished (ISO 8601, UTC); null before it. */
	updated_at: string | null;
}

/** A piece of a match line; `match` pieces are what the query matched (highlighted). */
export interface SnippetPart {
	text: string;
	match: boolean;
}

/**
 * One item in the results, a drawer list row. `path`: Rooms first, the item's own location last.
 * The match line: `matchField` is the kind of field the best match came from (`name`, `asset_id`,
 * `tags`, `manufacturer`, `model`, `barcode`, `serial`, `location`, `description`, `notes`,
 * `field`), `matchLabel` its name ("Serial", "Notes", a custom field's own name), `snippet` its
 * text around the match. All null / empty for an empty query.
 */
export interface SearchHit {
	id: string;
	name: string;
	assetId: string | null;
	quantity: number;
	thumbnailId: string | null;
	path: ItemPathSegment[];
	tags: ItemTagRef[];
	/** At home, lent (with the loan read for the device's date) or gone. */
	state: ItemState;
	createdAt: string;
	updatedAt: string;
	matchField: string | null;
	matchLabel: string | null;
	snippet: SnippetPart[];
}

/** A location whose name matches the typed query; `itemCount` counts nested items, gone ones not. */
export interface SearchPlace {
	id: string;
	name: string;
	/** Rooms first, the place itself last. */
	path: ItemPathSegment[];
	itemCount: number;
}

/** GET /api/search: a page of hits, the total across every page and the index status. */
export interface SearchResponse {
	hits: SearchHit[];
	total: number;
	offset: number;
	limit: number;
	status: SearchIndexStatus;
	/** The query with misspelt words corrected ("Did you mean: drill?"); null when none. */
	did_you_mean: string | null;
	/** Up to 3 matching locations; empty for an empty query. */
	places?: SearchPlace[];
	/** Up to 5 items similar in meaning when a typed query has few hits (Maybe you meant). */
	maybe_meant?: SearchHit[];
}

/** An item on loan, as Home's Lent out card names it (GET /api/search/counts). */
export interface SearchLoanRef {
	id: string;
	name: string;
	lentTo: string;
	dueBack: string | null;
	daysOverdue: number;
}

/**
 * GET /api/search/counts: items lent out (not gone), overdue by the device's date, and gone;
 * the most overdue loan and the next loan due (due today counts; null when there is none).
 */
export interface SearchCounts {
	lent: number;
	overdue: number;
	gone: number;
	firstOverdue: SearchLoanRef | null;
	nextDue: SearchLoanRef | null;
}
