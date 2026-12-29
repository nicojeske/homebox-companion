/**
 * Items API endpoints
 */

import type { HolderRef } from './entities';
import {
	request,
	requestBlob,
	requestFormData,
	requestBlobUrl,
	type BlobUrlResult,
} from './client';
import { apiLogger as log } from '../utils/logger';
import type { GoneReason, ItemDetail, ItemPathSegment, ItemState } from '../types';

export type { BlobUrlResult };

export interface UploadOptions {
	signal?: AbortSignal;
	/** Make this photo the item's primary one in the same call (docs/homebox-api.md, Photos). */
	primary?: boolean;
}

/** Build a `?a=1&b=2` query string, omitting undefined/empty values. */
function buildQueryString(params: Record<string, string | number | undefined>): string {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value !== undefined && value !== '') search.set(key, String(value));
	}
	const qs = search.toString();
	return qs ? `?${qs}` : '';
}

/** The server's answer to "may this Asset ID be written?". */
export type AssetIdCheck =
	| { ok: true }
	| {
			ok: false;
			code: 'automatic_zone' | 'held';
			message: string;
			holder: HolderRef | null;
	  };

/** The answer to writing an Asset ID: what was written, and what the item carried before. */
export interface AssetIdWrite {
	assetId: string;
	/** The previous Asset ID as a number (0 = none), for `restoreAssetId`. */
	previousAssetId: number;
	/** Who else held the previous number then (a shared Asset ID): Undo may give it back. */
	previousSharedWith: string[];
}

/** The answer to moving an Asset ID off its holder: who held it, and what the item carried. */
export interface AssetIdMove extends AssetIdWrite {
	holder: HolderRef;
}

/**
 * What one item state change wrote, or what was there before it (`server/schemas/item_state.py`):
 * custom fields by name (`null` = not there) and Homebox entity keys.
 */
export interface StateWrite {
	fields: Record<string, string | null>;
	entity: Record<string, unknown>;
}

/** A state change's snapshot: send it back unchanged to `undoState`. */
export interface StateUndo {
	before: StateWrite;
	after: StateWrite;
}

/** Every item state endpoint's answer: the toast's words, the snapshot for its Undo, the new state. */
export interface StateChangeResult {
	message: string;
	undo: StateUndo;
	state: ItemState;
}

/** Move's answer: also how many things went along inside the item (0 when that can't be said). */
export interface MoveResult extends StateChangeResult {
	inside: number;
}

/** Lend: `lentSince` omitted is kept for the same borrower, else today; `dueBack` optional. */
export interface LendInput {
	borrower: string;
	lentSince?: string | null;
	dueBack?: string | null;
}

/** Gone: `date` omitted is today; Sold takes buyer and price, Given away a recipient. */
export interface GoneInput {
	reason: GoneReason;
	date?: string;
	buyer?: string;
	price?: number;
	recipient?: string;
	note?: string;
}

export interface ItemUpdateData {
	assetId?: string | null;
	name?: string;
	description?: string;
	locationId?: string | null;
	parentId?: string | null;
	quantity?: number;
	insured?: boolean;
	archived?: boolean;
	tagIds?: string[] | null;
	manufacturer?: string | null;
	modelNumber?: string | null;
	serialNumber?: string | null;
	purchasePrice?: number | null;
	purchaseFrom?: string | null;
	notes?: string | null;
	/** Custom fields keyed by display name; null (or '') removes that field. */
	fields?: Record<string, string | null>;
}

/**
 * Simple item details for QR code lookups (Move Items feature).
 *
 * Renamed from `ItemDetail` (M2) to free that name for the richer `ItemDetail`
 * type in `$lib/types` returned by `GET /items/{id}` (the detail/edit page).
 */
export interface ItemQrLookupResult {
	id: string;
	name: string;
	assetId: string | null;
	thumbnailId: string | null;
	locationId: string | null;
	locationName: string | null;
}

/**
 * The draft's text values that can fill an item's empty fields (`server/schemas/item_state.py`
 * `DraftValues`); the one list both the one-call save and Update this item carry.
 */
export interface DraftValues {
	description?: string;
	manufacturer?: string;
	modelNumber?: string;
	serialNumber?: string;
	purchasePrice?: number;
	purchaseFrom?: string;
	notes?: string;
}

/** The body of `POST /api/items/quick-add` (`server/schemas/quick_add.py`). */
export interface QuickAddRequest extends DraftValues {
	name: string;
	locationId: string;
	quantity: number;
	tagIds: string[];
	assetId?: string;
	barcode?: string;
	moveTagFrom?: string;
	/** Custom field values by display name (the AI's; Submit all sends them). */
	customFields?: Record<string, string>;
}

/**
 * The body of `POST /api/items/{id}/state/from-draft` (Update this item): `values` and `barcode` fill
 * empty fields only, `assetId` goes on an item that is not Tagged, `locationId` moves it.
 */
export interface FromDraftBody {
	values?: DraftValues;
	assetId?: string;
	barcode?: string;
	locationId?: string;
}

/** One of an item's open hints (`server/services/item_problems.py`), in the server's order. */
export type ItemProblem =
	| 'no_photo'
	| 'not_tagged'
	| 'vague_name'
	| 'catch_all'
	| 'shared_asset_id';

/** Why a name is Vague (`server/services/item_problems.py`): "generic word", "shared with 3 items". */
export interface VagueReason {
	kind: string;
	text: string;
	sharedWith: number;
}

/**
 * `GET /items/{id}/problems`: the open hints, the Catch-all location behind `catch_all`, the
 * hints the group dismissed, and the reason behind `vague_name`.
 */
export interface ItemProblems {
	problems: ItemProblem[];
	catchAll?: { id: string; name: string } | null;
	dismissed?: ItemProblem[];
	vagueReason?: VagueReason | null;
	/** The item ids of the Likely duplicate group it is in (itself included); empty when in none. */
	duplicateGroup?: string[];
	/** Behind `shared_asset_id`: the tag number it shares and how many things hold it (itself included). */
	sharedAssetId?: { assetId: string; count: number } | null;
}

/** `POST /items/quick-add`'s answer: the created item and, with Move tag here, the old holder. */
export interface QuickAddResult {
	item: { id: string; name: string; assetId: string | null };
	movedFrom: { id: string; name: string; isLocation: boolean } | null;
}

/** Why an existing item is a likely duplicate of the draft (`server/schemas/duplicates.py`). */
export type DuplicateReason = 'barcode' | 'serial' | 'name';

/** One existing item that looks like the draft, best first. */
export interface DuplicateCandidate {
	id: string;
	name: string;
	assetId: string | null;
	quantity: number;
	thumbnailId: string | null;
	/** Rooms first, the item's own location last. */
	path: ItemPathSegment[];
	state: ItemState;
	reasons: DuplicateReason[];
}

/** What the draft is compared by; send what is filled. */
export interface DuplicateDraft {
	name?: string;
	serial?: string;
	barcode?: string;
}

/** One included card as the batch check reads it; `id` is echoed back. */
export interface DuplicateCardInput extends DuplicateDraft {
	id: string;
}

/** An earlier card in the list this card looks like. */
export interface CardMatch {
	cardId: string;
	reasons: DuplicateReason[];
}

/** One card's answer: existing candidates (best first) and the earlier cards it matches. */
export interface CardDuplicates {
	id: string;
	candidates: DuplicateCandidate[];
	matches: CardMatch[];
}

/** One item directly inside a container item. */
export interface ItemContent {
	id: string;
	name: string;
	quantity: number;
	thumbnailId: string | null;
}

export const items = {
	/** `POST /items/likely-duplicates/batch`: every included card in list order, one answer each. */
	likelyDuplicatesBatch: (cards: DuplicateCardInput[], signal?: AbortSignal) =>
		request<{ cards: CardDuplicates[] }>('/items/likely-duplicates/batch', {
			method: 'POST',
			body: JSON.stringify({ cards }),
			signal,
		}),

	/** Up to 3 existing items that look like the draft (`POST /items/likely-duplicates`). */
	likelyDuplicates: (draft: DuplicateDraft, signal?: AbortSignal) =>
		request<{ candidates: DuplicateCandidate[] }>('/items/likely-duplicates', {
			method: 'POST',
			body: JSON.stringify(draft),
			signal,
		}),

	/** The one-call save of Quick-add (`server/api/item_quick_add.py`); all or nothing. */
	quickAdd: (body: QuickAddRequest, signal?: AbortSignal) =>
		request<QuickAddResult>('/items/quick-add', {
			method: 'POST',
			body: JSON.stringify(body),
			signal,
		}),

	/** An item's open problems ("hints" on Quick-add's confirmation), from the search index. */
	problems: (itemId: string, signal?: AbortSignal) =>
		request<ItemProblems>(`/items/${itemId}/problems`, { signal }),

	/**
	 * Update an existing item.
	 * Used to set asset ID after creation (since asset ID cannot be set during creation).
	 */
	update: (itemId: string, data: ItemUpdateData, signal?: AbortSignal) => {
		log.debug(`Updating item ${itemId}:`, data);
		return request<unknown>(`/items/${itemId}`, {
			method: 'PUT',
			body: JSON.stringify(data),
			signal,
		});
	},

	/**
	 * Put an Asset ID on an item (GET-merge-PUT on the server, same refusal rule as update).
	 * The answer carries the previous Asset ID so the caller can offer Undo.
	 */
	putAssetId: (itemId: string, assetId: string, signal?: AbortSignal) =>
		request<AssetIdWrite>(`/items/${itemId}/asset-id`, {
			method: 'POST',
			body: JSON.stringify({ assetId }),
			signal,
		}),

	/** Undo `putAssetId`: 409 when the item's Asset ID changed since or the old tag was taken. */
	restoreAssetId: (itemId: string, write: AssetIdWrite, signal?: AbortSignal) =>
		request<{ message: string }>(`/items/${itemId}/asset-id/restore`, {
			method: 'POST',
			body: JSON.stringify({
				assetId: write.assetId,
				previousAssetId: write.previousAssetId,
				previousSharedWith: write.previousSharedWith,
			}),
			signal,
		}),

	/**
	 * Move tag here: clear the holder of `assetId` (an item or a location) and put the number on
	 * `itemId`, one server operation.
	 */
	moveAssetId: (assetId: string, itemId: string, signal?: AbortSignal) =>
		request<AssetIdMove>('/asset-ids/move', {
			method: 'POST',
			body: JSON.stringify({ assetId, itemId }),
			signal,
		}),

	/** Undo `moveAssetId`: one server operation that puts both Asset IDs back. */
	restoreAssetIdMove: (move: AssetIdMove, itemId: string, signal?: AbortSignal) =>
		request<{ message: string }>('/asset-ids/move/restore', {
			method: 'POST',
			body: JSON.stringify({
				assetId: move.assetId,
				itemId,
				previousAssetId: move.previousAssetId,
				previousSharedWith: move.previousSharedWith,
				holderId: move.holder.id,
			}),
			signal,
		}),

	/** Lend the item, or replace its loan (item state service, spec #40). */
	lend: (itemId: string, input: LendInput) =>
		request<StateChangeResult>(`/items/${itemId}/state/lend`, {
			method: 'POST',
			body: JSON.stringify(input),
		}),

	/** The loan is over: clears the three lent fields (409 when the item is not lent out). */
	returned: (itemId: string) =>
		request<StateChangeResult>(`/items/${itemId}/state/returned`, { method: 'POST' }),

	/** Gone: ends any loan, archives the item, records why (409 when it is already gone). */
	gone: (itemId: string, input: GoneInput) =>
		request<StateChangeResult>(`/items/${itemId}/state/gone`, {
			method: 'POST',
			body: JSON.stringify(input),
		}),

	/** Not gone after all: un-archives, clears the gone and sold fields (409 when not gone). */
	notGone: (itemId: string) =>
		request<StateChangeResult>(`/items/${itemId}/state/not-gone`, { method: 'POST' }),

	/** Move to a location: a lent item's loan ends, a gone item comes back (409 when already there). */
	move: (itemId: string, locationId: string) =>
		request<MoveResult>(`/items/${itemId}/state/move`, {
			method: 'POST',
			body: JSON.stringify({ locationId }),
		}),

	/** Merge locations: a new location, the loan or gone state kept (409 when already there). */
	relocate: (itemId: string, locationId: string) =>
		request<StateChangeResult>(`/items/${itemId}/state/relocate`, {
			method: 'POST',
			body: JSON.stringify({ locationId }),
		}),

	/** One more of these: add to the current quantity (409 when the item is gone). */
	addQuantity: (itemId: string, count: number) =>
		request<StateChangeResult>(`/items/${itemId}/state/add-quantity`, {
			method: 'POST',
			body: JSON.stringify({ count }),
		}),

	/** Add one Tag, the others stay (409 when the item carries it). Bulk Add tag. */
	addTag: (itemId: string, tagId: string) =>
		request<StateChangeResult>(`/items/${itemId}/state/add-tag`, {
			method: 'POST',
			body: JSON.stringify({ tagId }),
		}),

	/** Tag merge: the merged Tags off, the survivor on once, the rest stay (409 when it carries none). */
	mergeTags: (itemId: string, survivorId: string, mergedIds: readonly string[]) =>
		request<StateChangeResult>(`/items/${itemId}/state/merge-tags`, {
			method: 'POST',
			body: JSON.stringify({ survivorId, mergedIds }),
		}),

	/** Remove one Tag, the others stay (409 when the item does not carry it). Bulk Remove tag. */
	removeTag: (itemId: string, tagId: string) =>
		request<StateChangeResult>(`/items/${itemId}/state/remove-tag`, {
			method: 'POST',
			body: JSON.stringify({ tagId }),
		}),

	/** Update this item: a draft's values, tag and location on an existing item (nothing overwritten). */
	fromDraft: (itemId: string, body: FromDraftBody, signal?: AbortSignal) =>
		request<StateChangeResult>(`/items/${itemId}/state/from-draft`, {
			method: 'POST',
			body: JSON.stringify(body),
			signal,
		}),

	/**
	 * Undo a state change with its snapshot (409 when the item has changed since). `force` skips
	 * that check: the undo store's Undo touches only the snapshot's fields and does not ask.
	 */
	undoState: (itemId: string, undo: StateUndo, options: { force?: boolean } = {}) =>
		request<StateChangeResult>(`/items/${itemId}/state/undo${options.force ? '?force=true' : ''}`, {
			method: 'POST',
			body: JSON.stringify(undo),
		}),

	uploadAttachment: (itemId: string, file: File, options: UploadOptions = {}) => {
		// Log file details for diagnostics - helps identify empty/corrupted uploads
		log.debug(`Uploading attachment: item=${itemId}, file="${file.name}", size=${file.size} bytes`);
		if (file.size === 0) {
			log.warn(`Empty file being uploaded to item ${itemId}: ${file.name}`);
		} else if (file.size < 1000) {
			log.warn(
				`Suspiciously small file being uploaded to item ${itemId}: ${file.name} (${file.size} bytes)`
			);
		}

		const formData = new FormData();
		formData.append('file', file);
		if (options.primary) formData.append('primary', 'true');
		return requestFormData<unknown>(`/items/${itemId}/attachments`, formData, {
			errorMessage: 'Failed to upload attachment',
			signal: options.signal,
		});
	},

	/**
	 * Fetch a thumbnail image and return a blob URL with cleanup function.
	 *
	 * Pass `width` to request a downscaled variant (256/512/1024) sized for
	 * thumbnail/gallery display instead of the full original — the server
	 * caches both the original and each downscaled variant separately.
	 *
	 * IMPORTANT: Call `result.revoke()` when done to avoid memory leaks.
	 *
	 * @throws {ApiError} When the server returns a non-OK response (e.g., 404 for missing thumbnail)
	 * @throws {NetworkError} When a network-level error occurs (connection, DNS, timeout)
	 */
	/** What is directly inside a container item, by name. */
	contents: (itemId: string, signal?: AbortSignal) =>
		request<{ items: ItemContent[]; complete: boolean }>(`/items/${itemId}/contents`, { signal }),

	getThumbnail: (
		itemId: string,
		attachmentId: string,
		options?: { signal?: AbortSignal; width?: 256 | 512 | 1024 }
	): Promise<BlobUrlResult> => {
		const query = options?.width ? `?w=${options.width}` : '';
		return requestBlobUrl(`/items/${itemId}/attachments/${attachmentId}${query}`, options?.signal);
	},

	/**
	 * Fetch an attachment's original file (no downscaled rendition) as a Blob: the Crop & rotate
	 * editor edits the photo itself.
	 */
	getAttachmentBlob: (itemId: string, attachmentId: string, signal?: AbortSignal): Promise<Blob> =>
		requestBlob(`/items/${itemId}/attachments/${attachmentId}`, signal),

	/**
	 * Fetch a single item by its Homebox asset ID.
	 * Used by the Move Items feature to resolve scanned QR codes to item details.
	 */
	getByAssetId: (assetId: string, signal?: AbortSignal) =>
		request<ItemQrLookupResult>(`/items/by-asset-id/${encodeURIComponent(assetId)}`, { signal }),

	/**
	 * Ask whether an Asset ID may be written: the same rule item create and
	 * update enforce. `excludeId` is the item being edited, so its own Asset ID
	 * is not refused.
	 */
	checkAssetId: (assetId: string, excludeId?: string, signal?: AbortSignal) =>
		request<AssetIdCheck>(`/items/asset-id-check${buildQueryString({ assetId, excludeId })}`, {
			signal,
		}),

	/**
	 * Fetch full item details for the item detail/edit page.
	 */
	get: (itemId: string, signal?: AbortSignal) =>
		request<ItemDetail>(`/items/${itemId}`, { signal }),

	/**
	 * Delete an item from Homebox.
	 * Used for cleanup when item creation succeeds but attachment upload fails.
	 */
	delete: (itemId: string, signal?: AbortSignal) => {
		log.debug(`Deleting item: ${itemId}`);
		return request<{ message: string }>(`/items/${itemId}`, {
			method: 'DELETE',
			signal,
		});
	},

	/**
	 * Set (or unset) an attachment as the item's primary photo, optionally renaming it.
	 */
	setPrimaryAttachment: (
		itemId: string,
		attachmentId: string,
		primary: boolean,
		title?: string,
		signal?: AbortSignal
	) =>
		request<unknown>(`/items/${itemId}/attachments/${attachmentId}`, {
			method: 'PUT',
			body: JSON.stringify({ primary, title }),
			signal,
		}),

	/**
	 * Delete an attachment from an item.
	 */
	deleteAttachment: (itemId: string, attachmentId: string, signal?: AbortSignal) => {
		log.debug(`Deleting attachment ${attachmentId} from item ${itemId}`);
		return request<{ message: string }>(`/items/${itemId}/attachments/${attachmentId}`, {
			method: 'DELETE',
			signal,
		});
	},
};
