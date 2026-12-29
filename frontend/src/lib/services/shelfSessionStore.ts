/**
 * The shelf scan's session in IndexedDB (spec #46, ticket #166): one session per device, separate
 * from Quick-add's draft (its own database) and never expiring. The record (location, step,
 * tiles, cards, left-out, marks) is small plain data; the photos are Blobs in a second object
 * store keyed by photo id, so a debounced save of the record never rewrites a blob. A `summary`
 * record (step, location, counts, first photo) sits beside the session for Home's Resume card.
 *
 * The store only moves the record as a whole, whatever fields tiles and cards carry. The session
 * talks to the `ShelfStore` interface, so tests inject an in-memory one or run this one on
 * fake-indexeddb.
 */
import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import type { FormSnapshot } from '$lib/workflows/quickAddForm.svelte';
import type { EditState } from '$lib/photos/cropRotate';
import type { ThumbBox } from '$lib/shelf/thumbBox';
import type { ThisIsItLine } from '$lib/workflows/quickAddThisIsIt.svelte';
import { createLogger } from '$lib/utils/logger';

const log = createLogger({ prefix: 'ShelfSession' });

/** The shelf (or any location) as the scan flow carries it: its id and full path. */
export interface ShelfPlace {
	id: string;
	path: string;
}

export type ShelfStep = 'location' | 'capture' | 'review';
export const SHELF_STEPS: readonly ShelfStep[] = ['location', 'capture', 'review'];

/** A tile on Capture: one thing (default) or several things. Photos are ids into the blob store. */
export interface ShelfTileRecord {
	id: string;
	/** The first is primary. A several-things tile has exactly one. */
	photoIds: string[];
	kind: 'one' | 'several';
	/** The tag number the tile holds (a spare tag or Print tag, #168/#169); null until then. */
	number: string | null;
	/** A product barcode scanned onto the tile (#168). */
	barcode: string | null;
	/** Move tag here (#168): the item the number moves from on Submit all; nothing is written before. */
	moveFrom?: { id: string; name: string; isLocation: boolean } | null;
	/** Find items has read the tile (#170): it can no longer switch kind. */
	analysed: boolean;
	/**
	 * What the last read came to when it gave no cards: 'failed' (the call failed; `analysed`
	 * stays false so Find items and Retry read it again) or 'empty' (read, nothing found).
	 */
	outcome?: 'failed' | 'empty';
	/** Why the read failed, in plain words; absent on sessions stored before #205. */
	reason?: string;
}

export interface ShelfCardCrop {
	originalId: string;
	/** The cropped photo's id; null until the session has stored it. */
	photoId: string | null;
	/**
	 * The crop and turn as saved, in the original's pixels, to reopen the editor there. Absent on a
	 * square crop stored before #207 (it has a `transform` instead): that one reopens uncropped.
	 */
	edit?: EditState;
}

/**
 * A card on Review (spec #46, decisions): the item's form as Quick-add's plain-data
 * `FormSnapshot` (fields with their source chips and pills, location, Tags and "+ Tag" offers,
 * lookup, Asset tag number in `fields.assetTag`, Product barcode in `fields.barcode`, Move tag
 * here in `moveFrom`) plus the photo ids, the crop, the duplicate answers and what Submit all did. The card form maps
 * it to a form object when it opens.
 */
export interface ShelfCardRecord {
	id: string;
	/** The tile the card was read from. */
	tileId: string;
	form: FormSnapshot;
	/**
	 * Photo ids in the blob store, the first is primary. They belong to the TILE (a several-things
	 * tile's cards all point at its one photo): a card never deletes them, removing the tile does.
	 */
	photoIds: string[];
	/** Where the AI saw this card's thing on a several-things photo: only the thumbnail is cut. */
	thumbBox?: ThumbBox;
	/** The AI's custom field values (display name to text), carried to Submit all (#171). */
	customFields?: Record<string, string>;
	/**
	 * A several-things card the person cropped (#174, #207): `photoId` is the crop, a photo the card
	 * owns, which stands where the shelf photo `originalId` (the tile's) was. Use whole photo
	 * puts the original back.
	 */
	crop?: ShelfCardCrop;
	/** What Submit all did with the card (#171); absent until the run reaches it. */
	submit?: ShelfCardSubmit;
	/** Earlier cards the person answered "Two of them" to (#178): the pair's warning stays cleared. */
	differentFrom?: string[];
	/** Existing items the person answered "It's a different item" to (#177): their warning stays cleared. */
	notDuplicateOf?: string[];
}

/**
 * Submit all's record on a card: the item once it exists (the card then never creates again),
 * the photo ids that still have to go up, and why the last try failed.
 */
export interface ShelfCardSubmit {
	item?: { id: string; name: string; assetId: string | null; updated?: boolean };
	photosLeft?: string[];
	/** The card's photo count when its item was made ("1 of 3 photos didn't upload"). */
	photoTotal?: number;
	error?: string;
}

/**
 * What "Same thing" added to the earlier card (#178), so Put back can undo exactly that: the
 * photo ids it appended, the empty fields it filled (with the value written) and the tag number
 * it moved over (with its Move tag here holder).
 */
export interface ShelfCardMerge {
	photoIds: string[];
	fields: { name: string; value: string }[];
	tag: string | null;
}

/**
 * Why a card is left out (spec #46): "removed" (× on Review, #172); "have" (#177: the card is
 * an item already in Homebox and Submit all updates it: `will` is the line "moves here, +1
 * photo, +tag", `plan` is the update #177 applies); "same" (#178: the card is the same thing as
 * card `cardId`, which absorbed it). Put back reverses any of them.
 */
export type ShelfLeftOutReason =
	| { kind: 'removed' }
	| { kind: 'have'; itemId: string; itemName: string; will: string; plan?: ThisIsItLine[] }
	| { kind: 'same'; cardId: string; merged?: ShelfCardMerge };

/**
 * A left-out entry keeps the whole card (it is no longer in `cards`, so Submit all, Print n and
 * the duplicate checks never see it) and where it stood, so Put back restores it in place.
 */
export interface ShelfLeftOutRecord {
	/** The card's id. */
	id: string;
	card: ShelfCardRecord;
	/** The card's place among its tile's cards when it left, for Put back. */
	slot: number;
	reason: ShelfLeftOutReason;
}

export interface ShelfSessionRecord {
	version: 1;
	/** The shelf's location id; null until one is picked. */
	location: string | null;
	step: ShelfStep;
	tiles: ShelfTileRecord[];
	cards: ShelfCardRecord[];
	leftOut: ShelfLeftOutRecord[];
	/** The marked tile (Capture) and card (Review): the next scan goes there. */
	marks: {
		tile: string | null;
		card: string | null;
		chosen?: string | null;
		tagged?: string | null;
	};
	createdAt: number;
	updatedAt: number;
}

/** What Home's Resume shelf scan card reads. */
export interface ShelfSummary {
	step: ShelfStep;
	location: string | null;
	tiles: number;
	cards: number;
	/** The first photo, if any. */
	photo: Blob | null;
	updatedAt: number;
}

export interface ShelfStore {
	load(): Promise<ShelfSessionRecord | null>;
	/** Resolves false when the session could not be written (storage full or unavailable). */
	save(session: ShelfSessionRecord): Promise<boolean>;
	/** Drops the session, its summary and every photo. */
	clear(): Promise<void>;
	summary(): Promise<ShelfSummary | null>;
	putPhoto(id: string, blob: Blob): Promise<boolean>;
	getPhoto(id: string): Promise<Blob | null>;
	deletePhotos(ids: readonly string[]): Promise<void>;
}

export function newSessionRecord(
	location: string | null,
	step: ShelfStep,
	now: number
): ShelfSessionRecord {
	return {
		version: 1,
		location,
		step,
		tiles: [],
		cards: [],
		leftOut: [],
		marks: { tile: null, card: null },
		createdAt: now,
		updatedAt: now,
	};
}

const DB_NAME = 'hbc-shelf-session';
const DB_VERSION = 1;
const SESSION_STORE = 'session';
const PHOTO_STORE = 'photos';
const SESSION_KEY = 'current';
const SUMMARY_KEY = 'summary';

/** The retired scan flow's recovery database (spec #46): its sessions are dropped, not migrated. */
const OLD_SCAN_RECOVERY_DB = 'hbc-scan-recovery';

export class IdbShelfStore implements ShelfStore {
	#db: Promise<IDBPDatabase> | null = null;

	#open(): Promise<IDBPDatabase> {
		if (!this.#db) {
			// Best effort, once per page load; a missing database is a no-op.
			deleteDB(OLD_SCAN_RECOVERY_DB).catch((error) =>
				log.warn('Could not drop the old recovery database:', error)
			);
		}
		this.#db ??= openDB(DB_NAME, DB_VERSION, {
			upgrade(db) {
				db.createObjectStore(SESSION_STORE);
				db.createObjectStore(PHOTO_STORE);
			},
		});
		return this.#db;
	}

	async load(): Promise<ShelfSessionRecord | null> {
		try {
			const db = await this.#open();
			return ((await db.get(SESSION_STORE, SESSION_KEY)) as ShelfSessionRecord | undefined) ?? null;
		} catch (error) {
			log.warn('Could not read the session:', error);
			return null;
		}
	}

	async save(session: ShelfSessionRecord): Promise<boolean> {
		try {
			const db = await this.#open();
			const firstPhotoId = session.tiles.find((t) => t.photoIds.length > 0)?.photoIds[0];
			const tx = db.transaction([SESSION_STORE, PHOTO_STORE], 'readwrite');
			const photo = firstPhotoId
				? (((await tx.objectStore(PHOTO_STORE).get(firstPhotoId)) as Blob | undefined) ?? null)
				: null;
			const summary: ShelfSummary = {
				step: session.step,
				location: session.location,
				tiles: session.tiles.length,
				cards: session.cards.length,
				photo,
				updatedAt: session.updatedAt,
			};
			tx.objectStore(SESSION_STORE).put(session, SESSION_KEY);
			tx.objectStore(SESSION_STORE).put(summary, SUMMARY_KEY);
			await tx.done;
			return true;
		} catch (error) {
			log.warn('Could not save the session:', error);
			return false;
		}
	}

	async clear(): Promise<void> {
		try {
			const db = await this.#open();
			const tx = db.transaction([SESSION_STORE, PHOTO_STORE], 'readwrite');
			tx.objectStore(SESSION_STORE).clear();
			tx.objectStore(PHOTO_STORE).clear();
			await tx.done;
		} catch (error) {
			log.warn('Could not clear the session:', error);
		}
	}

	async summary(): Promise<ShelfSummary | null> {
		try {
			const db = await this.#open();
			return ((await db.get(SESSION_STORE, SUMMARY_KEY)) as ShelfSummary | undefined) ?? null;
		} catch (error) {
			log.warn('Could not read the session summary:', error);
			return null;
		}
	}

	async putPhoto(id: string, blob: Blob): Promise<boolean> {
		try {
			const db = await this.#open();
			await db.put(PHOTO_STORE, blob, id);
			return true;
		} catch (error) {
			log.warn('Could not store a photo:', error);
			return false;
		}
	}

	async getPhoto(id: string): Promise<Blob | null> {
		try {
			const db = await this.#open();
			return ((await db.get(PHOTO_STORE, id)) as Blob | undefined) ?? null;
		} catch (error) {
			log.warn('Could not read a photo:', error);
			return null;
		}
	}

	async deletePhotos(ids: readonly string[]): Promise<void> {
		if (ids.length === 0) return;
		try {
			const db = await this.#open();
			const tx = db.transaction(PHOTO_STORE, 'readwrite');
			for (const id of ids) tx.store.delete(id);
			await tx.done;
		} catch (error) {
			log.warn('Could not delete photos:', error);
		}
	}
}

export const idbShelfStore: ShelfStore = new IdbShelfStore();
