/**
 * Consolidated type definitions for Homebox Companion
 *
 * This file contains all shared types organized by domain:
 * - Domain models (Location, Tag, Item)
 * - API types (requests/responses)
 * - Workflow types (the shelf scan's Thumbnail editor transform)
 */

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
	/** Items carrying it (`GET /tags`; absent on a Tag just created). */
	itemCount?: number;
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
// WORKFLOW TYPES - Shelf scan
// =============================================================================

/** Thumbnail editor transform state */
export interface ThumbnailTransform {
	scale: number;
	rotation: number;
	offsetX: number;
	offsetY: number;
	sourceImageIndex: number;
	dataUrl: string | null;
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

/**
 * Request to change a location: only the keys given change. `parent_id: null` moves it to the
 * top level; leaving `parent_id` out keeps the parent.
 */
export interface LocationUpdateRequest {
	name?: string;
	description?: string;
	parent_id?: string | null;
	/** Flag or unflag the Catch-all location (kept by the app, not in Homebox). */
	catch_all?: boolean;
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
	/** New Tag names the AI suggested (not yet in Homebox) */
	suggested_tags?: string[] | null;
}

/** Minimal tag reference embedded in an item search result */
export interface ItemTagRef {
	id: string;
	name: string;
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
	/** Homebox made the photo's thumbnail; deleting a photo before that can wedge Homebox. */
	hasThumbnail?: boolean;
}

/** One ancestor location in the item's breadcrumb path */
export interface ItemPathSegment {
	id: string;
	name: string;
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

/** Response from correction operation */
export interface CorrectionResponse {
	items: DetectedItem[];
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
