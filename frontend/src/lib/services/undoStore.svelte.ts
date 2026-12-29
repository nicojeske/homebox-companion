/**
 * The undo store (spec #44): one store for the Move task's log and the last bulk batch, plus the
 * Move task's Destination.
 *
 * An entry is one item's change: what the log shows (name, photo, label) and the snapshot the item
 * state service returned. Undo writes that snapshot back through the service with `force`, so it
 * touches only the snapshot's fields and does not check whether anything else changed the item
 * since (the Move task turns that off for a row of an earlier visit). Everything is persisted in IndexedDB (`hbc-move`) after every change. Items waiting for a
 * destination live elsewhere and are never stored here.
 *
 * Retention: the move log keeps entries 7 days (dropped when the store loads); the last bulk batch
 * stays until the next bulk action replaces it; a location Destination is kept for one hour from
 * when it was set, Lend and Gone are never persisted (the Move task also drops them on leaving).
 *
 * The data survives an expired session. It is stored with its owner's email: a deliberate sign-out
 * and a collection switch `clear` it, somebody else's sign-in is told apart by `ownedByOther`.
 */
import { errorMessage } from '$lib/utils/errorMessage';
import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import { cleanup, type Dismissal } from '$lib/api/cleanup';
import { items, type StateUndo } from '$lib/api/items';
import { createLogger } from '$lib/utils/logger';
import { ApiError } from '$lib/api/client';
import type { ScannedCode } from '$lib/utils/scanCode';
import type { Destination } from './destinationWriter';
import type { BulkActionSpec } from './bulkActions';

const log = createLogger({ prefix: 'UndoStore' });

const DB_NAME = 'hbc-move';
const STORE_NAME = 'state';
const STATE_KEY = 'current';
/** Databases this one replaces, deleted on first open (their location-only entries are not carried over). */
const REPLACED_DBS = ['hbc-relocate', 'hbc-relocate-location'];

const MOVE_LOG_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DESTINATION_TTL_MS = 60 * 60 * 1000;

/** What a caller knows about one change; the store adds `id`, `at` and `undone`. */
export interface UndoEntryInput {
	itemId: string;
	name: string;
	photoId: string | null;
	/** What the log shows: "moved", "returned from Jonas and moved", "sold"... */
	label: string;
	/** The label is brass: the change ends or switches a loan or brings an item back. */
	highlight?: boolean;
	/** Where the item was filed (the log's "→ Garage"), when it was filed under a Destination. */
	destination?: string;
	/** The place a moved item came from ("Garage"); absent on rows stored before this was kept. */
	origin?: string;
	/** How many things went along inside a moved item. */
	inside?: number;
	/** Absent on a row that wrote nothing (no-op, failed): there is nothing to undo. */
	snapshot?: StateUndo;
	/**
	 * A bulk Dismiss's one entry (spec #45): every dismissal the batch wrote, which Undo restores
	 * in one call. The entry stands for all those items, not one (`itemId` is the first).
	 */
	dismissals?: Dismissal[];
	/** How the row ended; a row stored before this field existed is done. */
	status?: 'done' | 'noop' | 'failed';
	/** Why a failed row failed. */
	reason?: string;
	/** The Destination a Move row was filed under, so Retry works after a reload. */
	under?: Destination;
	/**
	 * A Move row for a code that could not be looked up (`itemId` is then ''): Retry looks it up
	 * and files what it finds.
	 */
	code?: ScannedCode;
	/** A failed row failed for want of a connection. */
	offline?: boolean;
	/** A failed row the server refused for good: it has no Retry and is not counted. */
	final?: boolean;
	/** The Move visit the row was filed in (epoch ms when it began): the log groups by it. */
	visit?: number;
	/** A Move row's place in its visit's scans. */
	scan?: number;
	/** How many Destinations had been chosen in the visit when a Move row was scanned. */
	choice?: number;
}

export interface UndoEntry extends UndoEntryInput {
	id: string;
	/** Epoch ms when the change was filed. */
	at: number;
	undone: boolean;
}

/** How many items an entry stands for: a bulk Dismiss's entry holds the whole batch. */
export const entryWeight = (entry: Pick<UndoEntry, 'dismissals'>): number =>
	entry.dismissals?.length ?? 1;

/** One selected item's place in a bulk run. */
export interface BulkRow {
	id: string;
	name: string;
	photoId: string | null;
	status: 'pending' | 'done' | 'skipped' | 'failed' | 'notDone';
	/** Why it failed, was skipped or was not done. */
	reason?: string;
}

/**
 * What the bulk runner keeps of the run so its result sheet can come back after a reload: the
 * action (as data), one row per selected item, and where the sheet is.
 */
export interface BulkRunRecord {
	spec: BulkActionSpec;
	rows: BulkRow[];
	/** The batch Undo is running or ran (the sheet then shows undo counts). */
	undoing: boolean;
	/** Entries the batch Undo could not write back, with the reason. */
	undoFailed: { entryId: string; name: string; reason: string }[];
	/** The result sheet was closed (Done): it does not come back after a reload. */
	closed: boolean;
}

export interface BulkBatch {
	/** The bulk action's name for the batch Undo ("Move to Garage"). */
	action: string;
	at: number;
	entries: UndoEntry[];
	run?: BulkRunRecord;
}

/** `changed`: not written because the item changed since (only an unforced Undo). */
export type UndoResult = { ok: true } | { ok: false; reason: string; changed?: boolean };

interface Persisted {
	/** The owner's email, lower case; absent on data stored before it was kept. */
	owner?: string;
	moveLog: UndoEntry[];
	bulkBatch: BulkBatch | null;
	destination: { value: Destination; setAt: number } | null;
}

export interface UndoStoreOptions {
	now?: () => number;
}

export class UndoStore {
	/** The Move task's log, newest first. */
	moveLog = $state<UndoEntry[]>([]);
	/** The last bulk batch (entries in the order they were filed), or none yet. */
	bulkBatch = $state<BulkBatch | null>(null);
	/** The Move task's Destination; `expireDestination` drops one that must not come back. */
	destination = $state<Destination | null>(null);

	#destinationSetAt = 0;
	#owner: string | null = null;
	#now: () => number;
	#ready: Promise<void> | null = null;
	#dbPromise: Promise<IDBPDatabase> | null = null;
	#saving: Promise<void> = Promise.resolve();

	constructor(options: UndoStoreOptions = {}) {
		this.#now = options.now ?? Date.now;
	}

	/** Epoch ms when the Destination was set. */
	get destinationSetAt(): number {
		return this.#destinationSetAt;
	}

	/** Take a row out of the move log: one that wrote nothing and has nothing left to say. */
	async remove(entryId: string): Promise<void> {
		await this.load();
		this.moveLog = this.moveLog.filter((e) => e.id !== entryId);
		await this.#save();
	}

	/** Open the database and restore the state. Safe to call again; later calls share the first. */
	load(): Promise<void> {
		return (this.#ready ??= this.#load());
	}

	/** File an entry in the move log (newest first) or in the current bulk batch (in order). */
	async add(target: 'move' | 'bulk', input: UndoEntryInput): Promise<UndoEntry> {
		await this.load();
		const entry: UndoEntry = {
			...input,
			id: crypto.randomUUID(),
			at: this.#now(),
			undone: false,
		};
		if (target === 'move') {
			this.moveLog = [entry, ...this.moveLog];
		} else {
			const batch = this.bulkBatch ?? { action: '', at: entry.at, entries: [] };
			this.bulkBatch = { ...batch, entries: [...batch.entries, entry] };
		}
		await this.#save();
		return entry;
	}

	/** A bulk action begins: its batch replaces the last one. */
	async startBulkBatch(action: string): Promise<void> {
		await this.load();
		this.bulkBatch = { action, at: this.#now(), entries: [] };
		await this.#save();
	}

	/** Change an entry in place (a failed row retried), keeping its place in the log. */
	async update(entryId: string, patch: Partial<UndoEntryInput>): Promise<void> {
		await this.load();
		const entry = this.#find(entryId);
		if (!entry) return;
		Object.assign(entry, patch);
		await this.#save();
	}

	/**
	 * Write the entry's snapshot back. A failure leaves the entry as it was. A caller that holds an
	 * entry of a bulk batch replaced since passes the entry itself. `force: false` checks first
	 * that the item is unchanged since, and answers `changed` when it is not.
	 */
	async undo(
		which: string | UndoEntry,
		{ force = true }: { force?: boolean } = {}
	): Promise<UndoResult> {
		await this.load();
		const entry = typeof which === 'string' ? this.#find(which) : which;
		if (!entry) return { ok: false, reason: 'That entry is gone' };
		if (entry.undone) return { ok: true };
		if (!entry.snapshot && !entry.dismissals) return { ok: false, reason: 'Nothing to undo' };
		try {
			if (entry.dismissals) await cleanup.dismissals.remove($state.snapshot(entry.dismissals));
			else await items.undoState(entry.itemId, $state.snapshot(entry.snapshot!), { force });
		} catch (error) {
			if (!force && error instanceof ApiError && error.status === 409) {
				return { ok: false, reason: 'Changed since', changed: true };
			}
			return { ok: false, reason: errorMessage(error, 'Undo failed') };
		}
		entry.undone = true;
		await this.#save();
		return { ok: true };
	}

	/** Keep the current bulk run's record next to its batch (the bulk runner calls this as it goes). */
	async setBulkRun(run: BulkRunRecord): Promise<void> {
		await this.load();
		if (!this.bulkBatch) return;
		this.bulkBatch = { ...this.bulkBatch, run: JSON.parse(JSON.stringify(run)) };
		await this.#save();
	}

	/** Set (or with `null` clear) the Move task's Destination. */
	async setDestination(destination: Destination | null): Promise<void> {
		await this.load();
		this.destination = destination;
		this.#destinationSetAt = this.#now();
		await this.#save();
	}

	/** Whether the data is another user's than `email`'s. Data without an owner is nobody else's. */
	async ownedByOther(email: string): Promise<boolean> {
		await this.load();
		return this.#owner !== null && this.#owner !== email.toLowerCase();
	}

	/** From now on the data is `email`'s. */
	async claim(email: string): Promise<void> {
		await this.load();
		this.#owner = email.toLowerCase();
		await this.#save();
	}

	/**
	 * Forget everything (a collection switch, a sign-out): the log, the last batch and the
	 * Destination belong to the collection they were made in.
	 */
	async clear(): Promise<void> {
		await this.load();
		this.moveLog = [];
		this.bulkBatch = null;
		this.destination = null;
		this.#owner = null;
		await this.#save();
	}

	/** A new Move visit: keep only a location set within the last hour. */
	async expireDestination(): Promise<void> {
		await this.load();
		if (this.destination && !this.#keeps(this.destination, this.#destinationSetAt)) {
			await this.setDestination(null);
		}
	}

	#keeps(destination: Destination, setAt: number): boolean {
		return destination.kind === 'location' && this.#now() - setAt <= DESTINATION_TTL_MS;
	}

	#find(id: string): UndoEntry | undefined {
		return (
			this.moveLog.find((e) => e.id === id) ?? this.bulkBatch?.entries.find((e) => e.id === id)
		);
	}

	async #load(): Promise<void> {
		try {
			const db = await this.#db();
			const saved = (await db.get(STORE_NAME, STATE_KEY)) as Persisted | undefined;
			if (!saved) return;
			this.#owner = saved.owner ?? null;
			const now = this.#now();
			this.moveLog = (saved.moveLog ?? []).filter((e) => now - e.at <= MOVE_LOG_TTL_MS);
			this.bulkBatch = saved.bulkBatch ?? null;
			if (saved.destination && this.#keeps(saved.destination.value, saved.destination.setAt)) {
				this.destination = saved.destination.value;
				this.#destinationSetAt = saved.destination.setAt;
			}
		} catch (error) {
			log.error('Could not restore the undo store', error);
		}
	}

	#db(): Promise<IDBPDatabase> {
		return (this.#dbPromise ??= (async () => {
			const db = await openDB(DB_NAME, 1, {
				upgrade: (database) => void database.createObjectStore(STORE_NAME),
			});
			for (const name of REPLACED_DBS) {
				try {
					await deleteDB(name);
				} catch (error) {
					log.warn(`Could not delete ${name}`, error);
				}
			}
			return db;
		})());
	}

	/** Persist the whole state; saves run one after another and never throw. */
	#save(): Promise<void> {
		// JSON round-trip unwraps the $state proxies.
		const state: Persisted = JSON.parse(
			JSON.stringify({
				owner: this.#owner ?? undefined,
				moveLog: this.moveLog,
				bulkBatch: this.bulkBatch,
				destination:
					this.destination?.kind === 'location'
						? { value: this.destination, setAt: this.#destinationSetAt }
						: null,
			})
		);
		this.#saving = this.#saving.then(async () => {
			try {
				await (await this.#db()).put(STORE_NAME, state, STATE_KEY);
			} catch (error) {
				log.error('Could not save the undo store', error);
			}
		});
		return this.#saving;
	}
}

export const undoStore = new UndoStore();
