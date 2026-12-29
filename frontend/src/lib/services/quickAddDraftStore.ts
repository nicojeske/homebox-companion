/**
 * Quick-add's draft in IndexedDB (spec #42, ticket #111): one draft per device, separate from
 * onboarding's recovery session (its own database, so a schema change of one never wipes the
 * other), never expiring. The form is stored as the plain snapshot `QuickAddForm` makes and the
 * photos as the File blobs themselves; a small `summary` record (name, time, first photo) is
 * kept beside it so Home's Resume draft card reads that and not every photo.
 *
 * The workflow talks to the `DraftStore` interface, so tests inject an in-memory one.
 */
import { browser } from '$app/environment';
import { openDB, type IDBPDatabase } from 'idb';
import { formHasContent, type FormSnapshot } from '$lib/workflows/quickAddForm.svelte';
import { createLogger } from '$lib/utils/logger';

const log = createLogger({ prefix: 'QuickAddDraft' });

export interface StoredDraft {
	form: FormSnapshot;
	/** In order; the first is primary. */
	photos: File[];
	/** Per photo: the AI has read it. Absent in older drafts, whose photos count as read. */
	photosRead?: boolean[];
	/** Epoch ms of the last edit. */
	updatedAt: number;
	/**
	 * Present once the item was created: the draft then only keeps the photos that did not upload
	 * (`photos`), and reopening `/add` shows the confirmation with Retry instead of the form.
	 */
	saved?: SavedMarker;
}

/** The created item a draft belongs to (see `StoredDraft.saved`). */
export interface SavedMarker {
	id: string;
	name: string;
	/** The location's full path. */
	path: string;
	assetId: string | null;
	/** The chosen primary photo has not uploaded yet: its retry asks for primary. */
	primaryPending: boolean;
}

/** What Home's Resume draft card shows. */
export interface DraftSummary {
	name: string;
	/** The first photo, if any. */
	photo: Blob | null;
	updatedAt: number;
}

export interface DraftStore {
	load(): Promise<StoredDraft | null>;
	/** Resolves false when the draft could not be written (storage full or unavailable). */
	save(draft: StoredDraft): Promise<boolean>;
	clear(): Promise<void>;
	summary(): Promise<DraftSummary | null>;
}

/**
 * The summary Home shows for a draft, `null` (no card) for one that only remembers a location;
 * "Unnamed item" is the card's job.
 */
export function summaryOf(draft: StoredDraft): DraftSummary | null {
	if (draft.photos.length === 0 && !formHasContent(draft.form)) return null;
	return {
		name: draft.form.fields.name?.value.trim() ?? '',
		photo: draft.photos[0] ?? null,
		updatedAt: draft.updatedAt,
	};
}

const DB_NAME = 'hbc-quick-add-draft';
const DB_VERSION = 1;
const STORE = 'draft';
const DRAFT_KEY = 'current';
const SUMMARY_KEY = 'summary';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
	if (!browser) return Promise.reject(new Error('IndexedDB not available in SSR'));
	dbPromise ??= openDB(DB_NAME, DB_VERSION, {
		upgrade(db) {
			if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
		},
	});
	return dbPromise;
}

export const idbDraftStore: DraftStore = {
	async load() {
		try {
			const db = await getDb();
			return ((await db.get(STORE, DRAFT_KEY)) as StoredDraft | undefined) ?? null;
		} catch (error) {
			log.warn('Could not read the draft:', error);
			return null;
		}
	},

	async save(draft) {
		try {
			const db = await getDb();
			const tx = db.transaction(STORE, 'readwrite');
			const summary = summaryOf(draft);
			await Promise.all([
				tx.store.put(draft, DRAFT_KEY),
				summary ? tx.store.put(summary, SUMMARY_KEY) : tx.store.delete(SUMMARY_KEY),
				tx.done,
			]);
			return true;
		} catch (error) {
			log.warn('Could not save the draft:', error);
			return false;
		}
	},

	async clear() {
		try {
			const db = await getDb();
			const tx = db.transaction(STORE, 'readwrite');
			await Promise.all([tx.store.delete(DRAFT_KEY), tx.store.delete(SUMMARY_KEY), tx.done]);
		} catch (error) {
			log.warn('Could not clear the draft:', error);
		}
	},

	async summary() {
		try {
			const db = await getDb();
			return ((await db.get(STORE, SUMMARY_KEY)) as DraftSummary | undefined) ?? null;
		} catch {
			return null;
		}
	},
};
