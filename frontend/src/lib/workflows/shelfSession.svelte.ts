/**
 * The shelf scan's session (spec #46): the one live copy of the stored record, saved debounced
 * after a change and at once on a step change. Pages never touch the record directly: they call
 * `update` (any change to tiles, cards, left-out or marks) or the named methods, so every change
 * is saved. Photos are Blobs kept in the store apart from the record (`addPhoto`, `photoBlob`),
 * and the record holds their ids. One per device, never expiring; `discard` is the only end.
 */
import { locationStore } from '$lib/stores/locations.svelte';
import { showToast } from '$lib/stores/ui.svelte';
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
	/** Tell the person the session could not be stored (a toast by default). */
	warn?: (message: string) => void;
	/** The full path of a location, for the cards that follow a shelf change. */
	pathOf?: (id: string) => string | undefined;
}

export class ShelfSession {
	record = $state<ShelfSessionRecord | null>(null);
	/** The stored session has been read (or there was none). */
	loaded = $state(false);

	readonly #store: ShelfStore;
	readonly #now: () => number;
	readonly #debounceMs: number;
	readonly #warn: (message: string) => void;
	readonly #pathOf: (id: string) => string | undefined;
	/** The last save failed and the person was told: one toast per run of failures. */
	#warned = false;
	#timer: ReturnType<typeof setTimeout> | null = null;
	#dirty = false;
	/** Saves run one after another, so an older snapshot never lands after a newer one. */
	#chain: Promise<unknown> = Promise.resolve();

	constructor(deps: ShelfSessionDeps = {}) {
		this.#store = deps.store ?? idbShelfStore;
		this.#now = deps.now ?? Date.now;
		this.#debounceMs = deps.debounceMs ?? SHELF_DEBOUNCE_MS;
		this.#pathOf = deps.pathOf ?? ((id) => locationStore.pathOf(id));
		this.#warn = deps.warn ?? ((message) => showToast(message, 'error'));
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

	/**
	 * The shelf changes: every card whose location is the old shelf goes to the new one (cards
	 * the person moved elsewhere keep theirs), left-out cards too, so Put back agrees.
	 */
	async setLocation(location: string): Promise<void> {
		if (!this.record) return;
		const before = this.record.location;
		this.record.location = location;
		const path = this.#pathOf(location);
		if (before && before !== location && path !== undefined) {
			const cards = [...this.record.cards, ...this.record.leftOut.map((e) => e.card)];
			for (const card of cards) {
				if (card.form.location?.id === before) {
					card.form.location = { id: location, path, source: card.form.location.source };
				}
			}
		}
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
		if (!(await this.#store.putPhoto(id, blob))) {
			this.#tellSaveFailed();
			throw new Error('The photo could not be stored on this device');
		}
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
		const done = this.#chain.then(async () => {
			const saved = await this.#store.save(snapshot);
			if (saved) this.#warned = false;
			else this.#tellSaveFailed();
		});
		this.#chain = done;
		return done;
	}

	/** The session lives on in memory, but a reload would lose it: say so once. */
	#tellSaveFailed(): void {
		if (this.#warned) return;
		this.#warned = true;
		this.#warn("Couldn't save the shelf scan on this device: it is lost if you reload");
	}
}

/** The app's session. */
export const shelfSession = new ShelfSession();
