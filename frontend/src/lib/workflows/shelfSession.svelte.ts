/**
 * The shelf scan's session (spec #46): the one live copy of the stored record, saved debounced
 * after a change and at once on a step change. Pages never touch the record directly: they call
 * `update` (any change to tiles, cards, left-out or marks) or the named methods, so every change
 * is saved. Photos are Blobs kept in the store apart from the record (`addPhoto`, `photoBlob`),
 * and the record holds their ids. One per device, never expiring; `discard` is the only end.
 *
 * Later tickets grow `ShelfSessionRecord` and call `update`; nothing here changes for that.
 */
import {
	idbShelfStore,
	newSessionRecord,
	type ShelfSessionRecord,
	type ShelfStep,
	type ShelfStore,
} from '$lib/services/shelfSessionStore';

/** Same as Quick-add's draft. */
export const SHELF_DEBOUNCE_MS = 600;

export interface ShelfSessionDeps {
	store?: ShelfStore;
	now?: () => number;
	debounceMs?: number;
}

export class ShelfSession {
	record = $state<ShelfSessionRecord | null>(null);
	/** The stored session has been read (or there was none). */
	loaded = $state(false);

	readonly #store: ShelfStore;
	readonly #now: () => number;
	readonly #debounceMs: number;
	#timer: ReturnType<typeof setTimeout> | null = null;
	#dirty = false;
	/** Saves run one after another, so an older snapshot never lands after a newer one. */
	#chain: Promise<unknown> = Promise.resolve();

	constructor(deps: ShelfSessionDeps = {}) {
		this.#store = deps.store ?? idbShelfStore;
		this.#now = deps.now ?? Date.now;
		this.#debounceMs = deps.debounceMs ?? SHELF_DEBOUNCE_MS;
	}

	get exists(): boolean {
		return this.record !== null;
	}
	get step(): ShelfStep | null {
		return this.record?.step ?? null;
	}
	get location(): string | null {
		return this.record?.location ?? null;
	}
	/** More than a bare location: there is something a new session would throw away. */
	get hasWork(): boolean {
		const r = this.record;
		return !!r && (r.tiles.length > 0 || r.cards.length > 0 || r.leftOut.length > 0);
	}

	async load(): Promise<void> {
		this.record = await this.#store.load();
		this.loaded = true;
	}

	/** Begins a new session (replacing a live one's record; photos of that one are the caller's to discard first). */
	async start(location: string | null, step: ShelfStep): Promise<void> {
		this.#cancelTimer();
		this.record = newSessionRecord(location, step, this.#now());
		await this.#save();
	}

	async setLocation(location: string): Promise<void> {
		if (!this.record) return;
		this.record.location = location;
		await this.#touchNow();
	}

	async goTo(step: ShelfStep): Promise<void> {
		if (!this.record || this.record.step === step) return;
		this.record.step = step;
		await this.#touchNow();
	}

	/** Any change to the record; saved after the debounce. */
	update(change: (record: ShelfSessionRecord) => void): void {
		if (!this.record) return;
		change(this.record);
		this.record.updatedAt = this.#now();
		this.#dirty = true;
		this.#cancelTimer();
		this.#timer = setTimeout(() => void this.flush(), this.#debounceMs);
	}

	/** Writes a pending change now (an app switch, a step change, leaving). */
	async flush(): Promise<void> {
		this.#cancelTimer();
		if (this.#dirty) await this.#save();
		else await this.#chain;
	}

	/** Stores a photo's bytes apart from the record and returns its id for the record to hold. */
	async addPhoto(blob: Blob): Promise<string> {
		const id = crypto.randomUUID();
		await this.#store.putPhoto(id, blob);
		return id;
	}

	photoBlob(id: string): Promise<Blob | null> {
		return this.#store.getPhoto(id);
	}

	removePhotos(ids: readonly string[]): Promise<void> {
		return this.#store.deletePhotos(ids);
	}

	/** Ends the session: the record, the summary and every photo go. */
	async discard(): Promise<void> {
		this.#cancelTimer();
		this.#dirty = false;
		this.record = null;
		const done = this.#chain.then(() => this.#store.clear());
		this.#chain = done;
		await done;
	}

	async #touchNow(): Promise<void> {
		if (!this.record) return;
		this.record.updatedAt = this.#now();
		await this.#save();
	}

	#cancelTimer(): void {
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = null;
	}

	#save(): Promise<void> {
		this.#cancelTimer();
		this.#dirty = false;
		if (!this.record) return this.#chain.then(() => undefined);
		// A plain copy: a $state proxy cannot go into IndexedDB.
		const snapshot = $state.snapshot(this.record) as ShelfSessionRecord;
		const done = this.#chain.then(() => this.#store.save(snapshot));
		this.#chain = done;
		return done.then(() => undefined);
	}
}

/** The app's session. */
export const shelfSession = new ShelfSession();
