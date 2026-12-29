/**
 * The Move task's state (spec #44, changed by #213): the Destination, the log of filed items and
 * the writes behind it. The page is a thin view; scans reach `handleCode` through the scan router,
 * and `moveVisit` keeps the task alive across a detour to an item, location or barcode page.
 *
 * A scan shows a row at once ("Looking up …"). An item then files in the background through the
 * Destination writer under the Destination at scan time, so changing the Destination later never
 * touches it, and the scan's signal (moved, already there, returned, failed) is given when the
 * write settles. The outcome is a done row (held in the undo store, so Undo and the next visit's
 * "earlier" log work), a grey no-op row (nothing written) or a failed row (reason, Retry). A code
 * that can't be looked up is a failed row too, holding the code; Retry looks it up and files it
 * under the Destination of scan time. A failed row is retired (no Retry) once the item has a newer
 * row. A no-op scan of an item this visit already filed there leaves no row of its own: the row it
 * has flashes (`#standingRow`). Every settled row is held in the undo store (so the log survives a
 * reload); only an item's newest live row can be undone (`#changedAgain`). Undo last and a forced
 * Undo are for this visit's rows; an earlier row asks first when the item changed since
 * (`undoQuestion`). Items scanned before a Destination wait in memory (`#waiting`) and are filed
 * once one is set. Items come from scans, from Add by name and from the list of a barcode several
 * items carry (`choices`, `pick`); while that list is open, a listed item's tag is the pick and
 * every other code is held until it closes.
 */
import type { BarcodeMatch } from '$lib/api/barcode';
import { ApiError } from '$lib/api/client';
import { moveSummary, recentLocations, type RecentLocation } from '$lib/move/history';
import type { ScannedCode } from '$lib/utils/scanCode';
import { errorMessage, isOffline } from '$lib/utils/errorMessage';
import { safeReturnTo } from '$lib/navigation/returnTo';
import type { MoveCode } from '$lib/scan/moveCode';
import type { ScanSignal } from '$lib/scan/feedback.svelte';
import type { TaskOutcome } from '$lib/scan/router.svelte';
import {
	destinationShort,
	destinationText,
	isMoveDestination,
	sameDestination,
	type MoveDestination,
} from '$lib/move/destinationText';
import type { Destination, WriteOutcome } from '$lib/services/destinationWriter';
import type { UndoEntry, UndoEntryInput, UndoStore } from '$lib/services/undoStore.svelte';

type LocationDestination = Extract<Destination, { kind: 'location' }>;

export interface MoveTaskDeps {
	store: UndoStore;
	classify: (code: ScannedCode) => Promise<MoveCode>;
	fileUnder: (itemId: string, destination: Destination) => Promise<WriteOutcome>;
	/** A location's name and the names above it (top level first); rejects when it is none. */
	describeLocation: (id: string) => Promise<{ name: string; path: string[] }>;
	toast: (message: string, type: 'success' | 'warning' | 'error') => void;
	/** The scan's physical signal, once its outcome is known. */
	signal: (outcome: ScanSignal) => void;
	/** Re-read counts and Search after a run of writes. */
	refresh: () => void;
	now?: () => number;
}

/** What the log shows for one row. */
export interface LogRow {
	key: string;
	itemId: string;
	name: string;
	photoId: string | null;
	/** The name of the place it was filed under ("Garage"); '' for a code with no Destination. */
	destination: string;
	/** The kind of that Destination; null when it isn't known. */
	kind: MoveDestination['kind'] | null;
	/** The place a moved item came from; null when it kept its place or that isn't known. */
	origin: string | null;
	/** How many things went along inside a moved item. */
	inside: number;
	/** Scanned again with nothing left to do: what to say, and how often (each time flashes). */
	repeat: { label: string; times: number } | null;
	/** `looking`: the code is being looked up (`name` is the code). */
	status: 'looking' | 'queued' | 'done' | 'noop' | 'failed';
	/** "moved", "returned from Jonas and moved", "already here"... */
	label: string;
	/** The label is brass (the change ends or switches a loan, or brings an item back). */
	highlight: boolean;
	/** Why a write or a lookup failed (status failed). */
	reason: string;
	/** A failed row the item has a newer row than: it has no Retry. */
	retired: boolean;
	undone: boolean;
	/** A newer row of the same item can still be undone: this one is grey and has no Undo. */
	changedAgain: boolean;
	canUndo: boolean;
	canRetry: boolean;
}

/** An item as `fileItem` takes it. */
export interface FiledItem {
	itemId: string;
	name: string;
	photoId: string | null;
}

/** An item scanned while there is no Destination: nothing is written, nothing is stored. */
export interface WaitingRow {
	key: string;
	itemId: string;
	name: string;
	photoId: string | null;
}

interface SessionRow {
	key: string;
	/** '' while the code is not looked up. */
	itemId: string;
	name: string;
	photoId: string | null;
	/** The Destination of scan time (Retry writes to this one); null for a code scanned without. */
	under: MoveDestination | null;
	/** The scanned code, until it has been looked up. */
	code: ScannedCode | null;
	status: LogRow['status'];
	label: string;
	highlight: boolean;
	reason: string;
	offline: boolean;
	entryId: string | null;
	repeat: LogRow['repeat'];
}

/** A location Destination restored from an earlier visit, not yet answered with Keep or Clear. */
export interface ResumedDestination {
	name: string;
	minutesAgo: number;
}

/** The question before undoing an earlier row whose item changed since. */
export interface UndoQuestion {
	entryId: string;
	name: string;
}

/** How a code is named in its row. */
const codeLabel = (code: ScannedCode): string => (code.kind === 'asset' ? code.assetId : code.raw);

const HOME = '/';

/** A row that wrote something and has not been undone. */
const isLive = (entry: UndoEntry): boolean => (entry.status ?? 'done') === 'done' && !entry.undone;

/** A row's thing: its item, or the code not yet looked up. */
const thing = (row: { itemId: string; name: string }): string => row.itemId || row.name;

const distinct = (values: string[]): number =>
	values.filter((value, at) => values.indexOf(value) === at).length;

export class MoveTask {
	#deps: MoveTaskDeps;
	/** This visit's rows, newest first; a settled row points at its undo store entry. */
	#session = $state<SessionRow[]>([]);
	/** Entries already in the store when the visit began: they show under "earlier". */
	#earlierIds = $state<string[]>([]);
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping, not state
	#chains = new Map<string, Promise<void>>();
	#pending = 0;
	#wroteSinceRefresh = false;
	#from = $state<string | null>(null);
	#seq = 0;
	/** Items scanned before any Destination, newest first. Memory only: a reload drops them. */
	#waiting = $state<WaitingRow[]>([]);
	/** Locations a tap found deleted: no longer offered. */
	#deleted = $state<string[]>([]);
	/** The items of a barcode several carry, while their list is open. */
	#choices = $state.raw<BarcodeMatch[] | null>(null);
	/** The barcode whose list is open. */
	#choiceCode: string | null = null;
	/** The unfiled row a Retry opened the list for. */
	#choiceRow: SessionRow | null = null;
	/** Codes scanned while the list was open, in scan order. */
	#held = $state<ScannedCode[]>([]);
	#draining = false;
	/** Why the last location read failed (other than a deleted location). */
	#lastLocationError: unknown = null;
	#resumed = $state.raw<ResumedDestination | null>(null);
	#undoQuestion = $state.raw<UndoQuestion | null>(null);

	constructor(deps: MoveTaskDeps) {
		this.#deps = deps;
	}

	/** The Destination (a location, Lend to or Gone), or null before one is set. */
	get destination(): MoveDestination | null {
		const d = this.#deps.store.destination;
		return isMoveDestination(d) ? d : null;
	}

	/** The Destination's location, for the picker's "here"; null for Lend to and Gone. */
	get location(): LocationDestination | null {
		const d = this.destination;
		return d?.kind === 'location' ? d : null;
	}

	/** "Home › Garage": the full path of the Destination. */
	get destinationPath(): string {
		return this.destinationText?.title ?? '';
	}

	/** The divider's words: its title and, for Lend to and Gone, the line under it. */
	get destinationText(): { title: string; detail: string | null } | null {
		const d = this.destination;
		if (!d) return null;
		return destinationText(d);
	}

	/** "Waiting for a destination", newest first like the rest of the log. */
	get waitingRows(): WaitingRow[] {
		return this.#waiting;
	}

	/** The items of the scanned barcode to pick from; null while there is no list. */
	get choices(): BarcodeMatch[] | null {
		return this.#choices;
	}

	/** How many scans wait for the list to close. */
	get heldCount(): number {
		return this.#held.length;
	}

	/** The list's pick: filed like a scan of that item, signalled when the write settles. */
	pick(item: FiledItem): void {
		const row = this.#choiceRow;
		this.#choiceRow = null;
		if (row) {
			void this.#fileLooked(row, item);
			return;
		}
		void this.#add(item)?.then(this.#deps.signal);
	}

	/** The list was closed (with or without a pick): handle what was scanned meanwhile. */
	closeChoices(): void {
		this.#choices = null;
		this.#choiceCode = null;
		this.#choiceRow = null;
		void this.#drainHeld();
	}

	/** Restored from an earlier visit; null once answered, or once anything is scanned or set. */
	get resumed(): ResumedDestination | null {
		return this.#resumed;
	}

	/** Keep: the Destination stays, for another hour. */
	async keepDestination(): Promise<void> {
		if (!this.#resumed) return;
		this.#resumed = null;
		const current = this.destination;
		if (current) await this.#deps.store.setDestination($state.snapshot(current));
	}

	async clearDestination(): Promise<void> {
		this.#resumed = null;
		await this.#deps.store.setDestination(null);
	}

	get waitingCount(): number {
		return this.#waiting.length;
	}

	get visitRows(): LogRow[] {
		return this.#session.map((row) => this.#view(row));
	}

	/** Rows from earlier visits (within their 7 days), newest first. */
	get earlierRows(): LogRow[] {
		return this.#deps.store.moveLog
			.filter((entry) => this.#earlierIds.includes(entry.id) && !this.#inSession(entry.id))
			.map((entry) => this.#viewEntry(entry));
	}

	/** Offered while there is no Destination: where things were last moved to. */
	get recentLocations(): RecentLocation[] {
		return recentLocations(this.#deps.store.moveLog, this.#deleted);
	}

	/** Things this visit filed (not undone): an item filed twice counts once. */
	get doneCount(): number {
		const done = this.visitRows.filter((r) => r.status === 'done' && !r.undone);
		return distinct(done.map((r) => r.itemId));
	}

	/** Things of this visit that are not filed. */
	get notMovedCount(): number {
		return distinct(this.#session.filter((r) => this.#canRetry(r)).map(thing));
	}

	/**
	 * Every row with Retry, of this visit and earlier: how many things are not filed, and whether
	 * all of them for want of a connection.
	 */
	get notFiled(): { count: number; offline: boolean } {
		const rows = this.#retriable();
		return {
			count: distinct(rows.map(thing)),
			offline: rows.length > 0 && rows.every((r) => r.offline),
		};
	}

	/** Undo last is on while some row of this visit still has Undo. */
	get canUndoLast(): boolean {
		return this.#undoLastEntry() !== undefined;
	}

	get queuedCount(): number {
		return this.#session.filter((r) => r.status === 'queued').length;
	}

	/** Where Done goes: where the task was opened from, Home by default. */
	get doneTarget(): string {
		const target = safeReturnTo(this.#from);
		return target.split(/[?#]/, 1)[0] === '/move' ? HOME : target;
	}

	/** Resolves when every queued write has settled. */
	async whenIdle(): Promise<void> {
		await Promise.all([...this.#chains.values()]);
	}

	openedFrom(path: string | null): void {
		this.#from = path;
	}

	/** A new visit: restore the store and put everything already logged under "earlier". */
	async start(): Promise<void> {
		await this.#deps.store.expireDestination();
		this.#session = [];
		this.#waiting = [];
		this.#choices = null;
		this.#held = [];
		this.#undoQuestion = null;
		this.#earlierIds = this.#deps.store.moveLog.map((e) => e.id);
		const restored = this.destination;
		const now = this.#deps.now?.() ?? Date.now();
		this.#resumed = restored
			? {
					name: destinationShort(restored),
					minutesAgo: Math.floor((now - this.#deps.store.destinationSetAt) / 60_000),
				}
			: null;
	}

	/** The screen was left (tab, Back, a link): only a location is kept, for its hour. */
	async leave(): Promise<void> {
		if (this.destination && !this.location) await this.#deps.store.setDestination(null);
	}

	/** Done: forget the Destination, then say what this visit moved once its writes are through. */
	async finish(): Promise<void> {
		await this.#deps.store.setDestination(null);
		await this.whenIdle();
		const moved = this.#session.flatMap((row) => {
			const view = this.#view(row);
			return row.under && view.status === 'done' && !view.undone && !view.changedAgain
				? [row.under]
				: [];
		});
		const left = this.notMovedCount;
		const summary = [moveSummary(moved), left ? `${left} not moved` : null]
			.filter(Boolean)
			.join(' · ');
		if (summary) this.#deps.toast(summary, left ? 'warning' : 'success');
	}

	/** One code from the scan router. Returns what the router does with it. */
	async handleCode(code: ScannedCode): Promise<TaskOutcome> {
		// A scan before Keep or Clear files as if Keep was tapped.
		void this.keepDestination();
		if (this.#choices) return this.#whileChoosing(code);
		if (this.#draining) {
			this.#held = [...this.#held, code];
			return 'deferred';
		}
		return this.#handle(code);
	}

	/** A listed item's tag is the pick; any other code waits for the list to close. */
	async #whileChoosing(code: ScannedCode): Promise<TaskOutcome> {
		// The same barcode again: its list is already up.
		if (code.kind === 'barcode' && code.raw === this.#choiceCode) return true;
		let found: MoveCode | null = null;
		try {
			found = await this.#deps.classify(code);
		} catch {
			// Looked up again (and made a failed row) once the list closes.
		}
		if (!this.#choices) return this.#handle(code);
		if (found && 'kind' in found && found.kind === 'item') {
			const { itemId } = found;
			if (this.#choices.some((match) => match.id === itemId)) {
				this.pick(found);
				this.closeChoices();
				return 'deferred';
			}
		}
		this.#held = [...this.#held, code];
		return 'deferred';
	}

	/** Handle the held codes in order, until one opens another list. */
	async #drainHeld(): Promise<void> {
		if (this.#draining) return;
		this.#draining = true;
		try {
			while (!this.#choices && this.#held.length > 0) {
				const [code, ...rest] = this.#held;
				this.#held = rest;
				const outcome = await this.#handle(code);
				if (typeof outcome === 'object') {
					const message = outcome.notForTask ?? `${codeLabel(code)} can't be used while moving`;
					this.#deps.toast(message, 'warning');
					this.#deps.signal('failed');
				} else if (outcome === true) {
					this.#deps.signal('moved');
				}
			}
		} finally {
			this.#draining = false;
		}
	}

	async #handle(code: ScannedCode): Promise<TaskOutcome> {
		const scanned = this.destination;
		const row = this.#unshift({ name: codeLabel(code), under: scanned, code, status: 'looking' });
		let found: MoveCode;
		try {
			found = await this.#deps.classify(code);
		} catch (error) {
			return this.#notLookedUp(row, error);
		}
		if ('notForTask' in found) {
			this.#drop(row);
			return found;
		}
		if (found.kind === 'location') {
			const read = await this.#setLocation(found.locationId);
			const error = this.#lastLocationError;
			const down = isOffline(error) || (error instanceof ApiError && error.status >= 500);
			if (read === 'unread' && down) return this.#notLookedUp(row, error);
			if (read === 'unread') this.#deps.toast('Could not read that location', 'error');
			this.#drop(row);
			if (read !== 'set') return false;
			await this.#discardUnfiled(code.raw);
			return true;
		}
		await this.#discardUnfiled(code.raw);
		if (found.kind === 'choose') {
			this.#drop(row);
			this.#choices = found.items;
			this.#choiceCode = code.raw;
			return true;
		}
		const under = scanned ?? this.destination;
		if (!under) {
			this.#drop(row);
			this.#wait(found);
			return true;
		}
		this.#fill(row, found, under);
		// The router waits for onCode before the next code: file in the background.
		void this.#write(row).then(this.#deps.signal);
		return 'deferred';
	}

	/** Make a location the Destination (the picker, a recent one); toasts "Destination: Garage". */
	async setLocation(locationId: string): Promise<boolean> {
		const read = await this.#setLocation(locationId);
		if (read === 'unread') this.#deps.toast('Could not read that location', 'error');
		return read === 'set';
	}

	/** `gone`: deleted (said here); `unread`: it could not be read, the caller says so. */
	async #setLocation(locationId: string): Promise<'set' | 'gone' | 'unread'> {
		try {
			const { name, path } = await this.#deps.describeLocation(locationId);
			this.#resumed = null;
			await this.#deps.store.setDestination({ kind: 'location', id: locationId, name, path });
			this.#deps.toast(`Destination: ${name}`, 'success');
			this.#fileWaiting();
			return 'set';
		} catch (error) {
			if (!(error instanceof ApiError && error.status === 404)) {
				this.#lastLocationError = error;
				return 'unread';
			}
			const name = this.recentLocations.find((l) => l.id === locationId)?.name;
			this.#deleted = [...this.#deleted, locationId];
			this.#deps.toast(`${name ?? 'That location'} is not there any more`, 'error');
			return 'gone';
		}
	}

	/** Make Lend to a Borrower or Gone for a reason the Destination (the picker's other tabs). */
	async setDestination(destination: Exclude<MoveDestination, LocationDestination>): Promise<void> {
		this.#resumed = null;
		await this.#deps.store.setDestination(destination);
		this.#fileWaiting();
	}

	/** File an item under the Destination, or keep it waiting while there is none (Add by name). */
	fileItem(item: FiledItem): void {
		void this.keepDestination();
		void this.#add(item);
	}

	#add(item: FiledItem): Promise<ScanSignal> | null {
		const under = this.destination;
		if (under) return this.#file(item, under);
		this.#wait(item);
		return null;
	}

	#wait({ itemId, name, photoId }: FiledItem): void {
		if (this.#waiting.some((w) => w.itemId === itemId)) return;
		this.#waiting = [{ key: `wait-${++this.#seq}`, itemId, name, photoId }, ...this.#waiting];
	}

	/** Take a waiting item off the list. Nothing was written, so there is nothing to undo. */
	removeWaiting(key: string): void {
		this.#waiting = this.#waiting.filter((w) => w.key !== key);
	}

	/** The open "Changed since, undo anyway?" question, or null. */
	get undoQuestion(): UndoQuestion | null {
		return this.#undoQuestion;
	}

	/** This visit's rows are forced back; an earlier row only if the item is unchanged since. */
	async undo(key: string): Promise<void> {
		const row = this.#session.find((r) => r.key === key);
		const entryId = row?.entryId ?? key;
		const force = row !== undefined;
		const result = await this.#deps.store.undo(entryId, { force });
		if (result.ok) this.#deps.refresh();
		else if (result.changed) {
			const name = this.#entry(entryId)?.name ?? '';
			this.#undoQuestion = { entryId, name };
		} else this.#deps.toast(result.reason, 'error');
	}

	async undoAnyway(): Promise<void> {
		const question = this.#undoQuestion;
		if (!question) return;
		this.#undoQuestion = null;
		const result = await this.#deps.store.undo(question.entryId);
		if (result.ok) this.#deps.refresh();
		else this.#deps.toast(result.reason, 'error');
	}

	cancelUndo(): void {
		this.#undoQuestion = null;
	}

	/** Undo the newest row of this visit that still has Undo. */
	async undoLast(): Promise<void> {
		const entry = this.#undoLastEntry();
		const row = entry && this.#session.find((r) => r.entryId === entry.id);
		if (row) await this.undo(row.key);
	}

	async retry(key: string): Promise<void> {
		const written = await this.#retry(key);
		await written.done;
	}

	/** Retry every row that has Retry, oldest first, so a location scanned in between applies. */
	async retryAll(): Promise<void> {
		const log = this.#deps.store.moveLog;
		const at = (row: LogRow) => {
			const entryId = this.#session.find((r) => r.key === row.key)?.entryId ?? row.key;
			return log.findIndex((e) => e.id === entryId);
		};
		const keys = this.#retriable()
			.map((row) => ({ key: row.key, at: at(row) }))
			.sort((a, b) => b.at - a.at)
			.map((row) => row.key);
		const writes: Promise<unknown>[] = [];
		for (const key of keys) {
			// A row opened a barcode's list: the rest waits for another tap.
			if (this.#choices) break;
			const written = await this.#retry(key);
			if (written.done) writes.push(written.done);
		}
		await Promise.all(writes);
	}

	/**
	 * Start one Retry; resolves once the code is looked up, with the write still running (wrapped,
	 * so awaiting this does not await the write).
	 */
	async #retry(key: string): Promise<{ done?: Promise<unknown> }> {
		const row = this.#session.find((r) => r.key === key) ?? this.#adopt(key);
		if (!row || !this.#canRetry(row)) return {};
		if (row.code) return this.#lookUpAgain(row);
		row.status = 'queued';
		row.reason = '';
		return { done: this.#write(row) };
	}

	/** A failed row from an earlier visit is retried as part of this one. */
	#adopt(entryId: string): SessionRow | null {
		const entry = this.#entry(entryId);
		if (entry?.status !== 'failed') return null;
		const under = isMoveDestination(entry.under) ? entry.under : null;
		if (!under && !entry.code) return null;
		return this.#unshift({
			itemId: entry.itemId,
			name: entry.name,
			photoId: entry.photoId,
			under,
			code: entry.code ?? null,
			status: 'failed',
			reason: entry.reason ?? '',
			offline: entry.offline ?? false,
			entryId: entry.id,
		});
	}

	async #lookUpAgain(row: SessionRow): Promise<{ done?: Promise<unknown> }> {
		const code = row.code!;
		row.status = 'looking';
		let found: MoveCode;
		try {
			found = await this.#deps.classify(code);
		} catch (error) {
			await this.#notLookedUp(row, error, false);
			return {};
		}
		if ('notForTask' in found) {
			await this.#forget(row);
			this.#deps.toast(found.notForTask ?? `${codeLabel(code)} can't be moved`, 'warning');
			return {};
		}
		if (found.kind === 'location') {
			const read = await this.#setLocation(found.locationId);
			if (read === 'unread') {
				await this.#notLookedUp(row, this.#lastLocationError, false);
				return {};
			}
			if (read === 'set') await this.#retarget(row);
			await this.#forget(row);
			return {};
		}
		if (found.kind === 'choose') {
			row.status = 'failed';
			this.#choices = found.items;
			this.#choiceCode = code.raw;
			this.#choiceRow = row;
			return {};
		}
		return { done: this.#fileLooked(row, found) };
	}

	/** An unfiled row whose item is now known: file it under the Destination of scan time. */
	async #fileLooked(row: SessionRow, item: FiledItem): Promise<void> {
		const under = row.under ?? this.destination;
		if (!under) {
			await this.#forget(row);
			this.#wait(item);
			return;
		}
		this.#fill(row, item, under);
		// Filed again since this scan: writing now would move it back.
		if (this.#hasNewer(row)) {
			row.status = 'failed';
			await this.#settle(row, { status: 'failed', label: '', reason: row.reason });
			return;
		}
		await this.#write(row);
	}

	/**
	 * A location code looked up late: what was scanned after it (and not yet looked up) goes there,
	 * as it would have had the lookup worked.
	 */
	async #retarget(location: SessionRow): Promise<void> {
		const under = this.destination;
		const log = this.#deps.store.moveLog;
		const at = log.findIndex((e) => e.id === location.entryId);
		if (!under || at < 0) return;
		const before = location.under;
		const same = (other: MoveDestination | null) =>
			before && other ? sameDestination(before, other) : before === other;
		for (const entry of log.slice(0, at)) {
			if (!entry.code || !same(isMoveDestination(entry.under) ? entry.under : null)) continue;
			const row = this.#session.find((r) => r.entryId === entry.id);
			if (row) row.under = { ...under };
			await this.#deps.store.update(entry.id, {
				under: $state.snapshot(under) as Destination,
				destination: destinationShort(under),
			});
		}
	}

	/** The code could not be looked up (or its location not read): a failed row holding it. */
	async #notLookedUp(row: SessionRow, error: unknown, signal = true): Promise<TaskOutcome> {
		row.status = 'failed';
		row.reason = errorMessage(error, 'Lookup failed');
		row.offline = isOffline(error);
		if (signal) this.#deps.signal('failed');
		if (!row.entryId) await this.#discardUnfiled(row.code!.raw);
		await this.#settle(row, { status: 'failed', label: '', reason: row.reason });
		return 'deferred';
	}

	/** Earlier failed rows of this very code say nothing any more. */
	async #discardUnfiled(raw: string): Promise<void> {
		const ids = this.#deps.store.moveLog.filter((e) => e.code?.raw === raw).map((e) => e.id);
		for (const id of ids) {
			this.#session = this.#session.filter((r) => r.entryId !== id);
			await this.#deps.store.remove(id);
		}
	}

	#unshift(
		fields: Partial<SessionRow> & Pick<SessionRow, 'name' | 'under' | 'status'>
	): SessionRow {
		this.#session = [
			{
				key: `row-${++this.#seq}`,
				itemId: '',
				photoId: null,
				code: null,
				label: '',
				highlight: false,
				reason: '',
				offline: false,
				entryId: null,
				repeat: null,
				...fields,
			},
			...this.#session,
		];
		return this.#session[0];
	}

	/** Turn a looked-up row into a queued one. */
	#fill(row: SessionRow, item: FiledItem, under: MoveDestination): void {
		row.itemId = item.itemId;
		row.name = item.name;
		row.photoId = item.photoId;
		row.under = { ...under };
		row.code = null;
		row.status = 'queued';
	}

	#drop(row: SessionRow): void {
		this.#session = this.#session.filter((r) => r.key !== row.key);
	}

	async #forget(row: SessionRow): Promise<void> {
		this.#drop(row);
		if (row.entryId) await this.#deps.store.remove(row.entryId);
	}

	/** The first Destination takes everything waiting, in scan order (oldest first). */
	#fileWaiting(): void {
		const under = this.destination;
		if (!under) return;
		const waiting = [...this.#waiting].reverse();
		this.#waiting = [];
		for (const w of waiting) void this.#file(w, under);
	}

	#file(item: FiledItem, under: MoveDestination): Promise<ScanSignal> {
		const row = this.#unshift({ name: item.name, under, status: 'queued' });
		this.#fill(row, item, under);
		return this.#write(row);
	}

	/** Write one row, one at a time per item so a repeat scan sees the first write. */
	#write(row: SessionRow): Promise<ScanSignal> {
		this.#pending++;
		const previous = this.#chains.get(row.itemId) ?? Promise.resolve();
		const run = previous.then(() => this.#run(row));
		this.#chains.set(
			row.itemId,
			run.then(() => {})
		);
		return run;
	}

	async #run(row: SessionRow): Promise<ScanSignal> {
		try {
			const outcome = await this.#deps.fileUnder(row.itemId, row.under!);
			if (outcome.kind === 'failed') {
				row.reason = outcome.reason;
				row.offline = outcome.offline ?? false;
				await this.#settle(row, { status: 'failed', reason: outcome.reason, label: '' });
				row.status = 'failed';
				return 'failed';
			}
			row.name = outcome.name;
			row.photoId = outcome.photoId;
			row.label = outcome.label;
			if (outcome.kind === 'noop') {
				const standing = row.entryId ? undefined : this.#standingRow(row);
				if (standing) {
					standing.repeat = { label: outcome.label, times: (standing.repeat?.times ?? 0) + 1 };
					this.#drop(row);
					return 'already';
				}
				await this.#settle(row, { status: 'noop', label: outcome.label });
				row.status = 'noop';
				return 'already';
			}
			await this.#settle(row, {
				status: 'done',
				label: outcome.label,
				highlight: outcome.highlight,
				snapshot: outcome.snapshot,
				origin: outcome.origin,
				inside: outcome.inside,
			});
			row.highlight = outcome.highlight;
			row.status = 'done';
			this.#wroteSinceRefresh = true;
			// Brass in the log: a loan ended or switched, or the item came back.
			return outcome.highlight ? 'returned' : 'moved';
		} finally {
			if (--this.#pending === 0 && this.#wroteSinceRefresh) {
				this.#wroteSinceRefresh = false;
				this.#deps.refresh();
			}
		}
	}

	/** Store the settled outcome: a new entry, or the row's failed entry changed in place. */
	async #settle(
		row: SessionRow,
		outcome: Pick<
			UndoEntryInput,
			'status' | 'reason' | 'label' | 'highlight' | 'snapshot' | 'origin' | 'inside'
		>
	): Promise<void> {
		const fields = {
			itemId: row.itemId,
			name: row.name,
			photoId: row.photoId,
			destination: row.under ? destinationShort(row.under) : '',
			under: row.under ? ($state.snapshot(row.under) as Destination) : undefined,
			code: row.code ? $state.snapshot(row.code) : undefined,
			offline: outcome.status === 'failed' && row.offline,
			reason: '',
			...outcome,
		};
		if (row.entryId) {
			await this.#deps.store.update(row.entryId, fields);
		} else {
			row.entryId = (await this.#deps.store.add('move', fields)).id;
		}
	}

	/**
	 * This visit's row that already says the item is where `row` would put it: the item's newest
	 * settled row, when that is done (not undone) or a no-op filed under the same Destination. A
	 * newer failed row gets a grey row on top instead, which retires it.
	 */
	#standingRow(row: SessionRow): SessionRow | undefined {
		const newest = this.#session.find((r) => {
			if (r.key === row.key || r.itemId !== row.itemId) return false;
			const { status, undone } = this.#view(r);
			return status === 'failed' || status === 'noop' || (status === 'done' && !undone);
		});
		if (!newest || newest.status === 'failed' || !newest.under) return undefined;
		return sameDestination(newest.under, row.under!) ? newest : undefined;
	}

	#entry(entryId: string): UndoEntry | undefined {
		return this.#deps.store.moveLog.find((e) => e.id === entryId);
	}

	#inSession(entryId: string): boolean {
		return this.#session.some((r) => r.entryId === entryId);
	}

	/** The item has a newer row: a stored one above, or a scan not settled yet. */
	#hasNewer(row: { itemId: string; entryId: string | null }): boolean {
		if (!row.itemId) return false;
		const log = this.#deps.store.moveLog;
		const at = log.findIndex((e) => e.id === row.entryId);
		return (
			log.slice(0, Math.max(at, 0)).some((e) => e.itemId === row.itemId) ||
			this.#session.some((r) => !r.entryId && r.itemId === row.itemId)
		);
	}

	#canRetry(row: SessionRow): boolean {
		return row.status === 'failed' && !this.#hasNewer(row);
	}

	#retriable(): (LogRow & { offline: boolean })[] {
		return [...this.visitRows, ...this.earlierRows]
			.filter((r) => r.canRetry)
			.map((r) => {
				const entryId = this.#session.find((s) => s.key === r.key)?.entryId ?? r.key;
				return { ...r, offline: this.#entry(entryId)?.offline ?? false };
			});
	}

	/** A done, live row of the same item sits above this one (newer) in the log. */
	#changedAgain(entry: UndoEntry): boolean {
		const log = this.#deps.store.moveLog;
		const at = log.indexOf(entry);
		return log.slice(0, at).some((e) => e.itemId === entry.itemId && isLive(e));
	}

	#undoLastEntry(): UndoEntry | undefined {
		return this.#deps.store.moveLog.find(
			(e) => this.#inSession(e.id) && isLive(e) && !this.#changedAgain(e)
		);
	}

	#view(row: SessionRow): LogRow {
		const entry = row.entryId ? this.#entry(row.entryId) : null;
		if (!entry || row.status === 'queued' || row.status === 'looking') {
			return {
				key: row.key,
				itemId: row.itemId,
				name: row.name,
				photoId: row.photoId,
				destination: row.under ? destinationShort(row.under) : '',
				kind: row.under?.kind ?? null,
				origin: null,
				inside: 0,
				repeat: null,
				status: row.status,
				label: row.label,
				highlight: row.highlight,
				reason: row.reason,
				retired: false,
				undone: false,
				changedAgain: false,
				canUndo: false,
				canRetry: false,
			};
		}
		return { ...this.#viewEntry(entry), key: row.key, repeat: row.repeat };
	}

	#viewEntry(entry: UndoEntry): LogRow {
		const status = entry.status ?? 'done';
		const changedAgain = status === 'done' && !entry.undone && this.#changedAgain(entry);
		const retired =
			status === 'failed' && this.#hasNewer({ itemId: entry.itemId, entryId: entry.id });
		return {
			key: entry.id,
			itemId: entry.itemId,
			name: entry.name,
			photoId: entry.photoId,
			destination: entry.destination ?? '',
			kind: isMoveDestination(entry.under) ? entry.under.kind : null,
			origin: entry.origin ?? null,
			inside: entry.inside ?? 0,
			repeat: null,
			status,
			label: entry.label,
			highlight: entry.highlight ?? false,
			reason: entry.reason ?? '',
			retired,
			undone: entry.undone,
			changedAgain,
			canUndo: isLive(entry) && !changedAgain,
			canRetry: status === 'failed' && !retired,
		};
	}
}
