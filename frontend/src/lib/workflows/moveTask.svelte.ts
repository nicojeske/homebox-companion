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
 * row. A write the server refuses for good (422) has no Retry and is not counted as not filed. A no-op scan of an item this visit already filed there leaves no row of its own: the row it
 * has flashes (`#standingRow`). Every settled row is held in the undo store (so the log survives a
 * reload); only an item's newest live row can be undone (`#changedAgain`). Undo last and a forced
 * Undo are for this visit's rows; an earlier row asks first when the item changed since
 * (`undoQuestion`). Retry all covers this visit's rows; Retry on an earlier row asks first, naming
 * where it would go (`retryQuestion`). A location scanned again after its scan failed takes the
 * unfiled rows scanned after it, up to the next Destination chosen (`#retarget`). Items scanned before a Destination wait in memory (`#waiting`) and are filed
 * once one is set. Items come from scans, from Add by name and from the list of a barcode several
 * items carry (`choices`, `pick`); while that list is open, a listed item's tag is the pick and
 * every other code is held until it closes.
 *
 * Codes are looked up as they come (each shows its row at once) and applied one after another in
 * scan order (`#turn`), so a location code changes the Destination of the codes after it only.
 * Done shows the finish screen (`finishing`, `finishGroups`, `undoAll`, `nextBox`). `reset`
 * empties the task for a collection switch or a logout; work still in flight is then dropped.
 */
import type { BarcodeMatch } from '$lib/api/barcode';
import { ApiError } from '$lib/api/client';
import { byVisit, moveSummary, recentLocations, type RecentLocation } from '$lib/move/history';
import { placeName, type Place } from '$lib/move/placeName';
import { codeKey, type ScannedCode } from '$lib/utils/scanCode';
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
	type SetDestination,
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
	/** Every location, to tell which names need their parent added. */
	loadPlaces?: () => Promise<Place[]>;
	toast: (message: string, type: 'success' | 'warning' | 'error') => void;
	/** The scan's physical signal, once its outcome is known. */
	signal: (outcome: ScanSignal) => void;
	/** Rejects with a 404 when there is no such location or item any more. */
	checkPlace?: (id: string) => Promise<unknown>;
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
	/** A failed row the server refused for good: it has no Retry. */
	final: boolean;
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
	/** Scan order within the visit. */
	scan: number;
	/** How many Destinations had been chosen when it was scanned. */
	choice: number;
	/** An earlier visit's row taken up by Retry: not part of Retry all, and Retry asks again. */
	earlier: boolean;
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

/** The question before retrying an earlier visit's row. */
export interface RetryQuestion {
	key: string;
	message: string;
}

/** What a lookup came to, kept until the code's turn. */
type Looked = { found: MoveCode } | { error: unknown };

/** The finish screen's list of what went to one Destination. */
export interface FinishGroup {
	key: string;
	title: string;
	rows: LogRow[];
}

/** One earlier visit's rows. */
export interface EarlierVisit {
	at: number;
	rows: LogRow[];
}

/** How a code is named in its row; different codes read differently (`thing` counts by it). */
const codeLabel = (code: ScannedCode): string => {
	if (code.kind === 'asset') return code.assetId;
	if (code.kind === 'location') return `Location code ${code.locationId.slice(0, 8)}`;
	return code.raw;
};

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
	#resumed = $state.raw<{ minutesAgo: number } | null>(null);
	/** The last code's turn: the next one is applied after it. */
	#turn: Promise<unknown> = Promise.resolve();
	/** Rows of codes whose turn has not come or not ended, in scan order. */
	#inLine: SessionRow[] = [];
	/** Goes up on `reset`: work begun before it is dropped. */
	#generation = 0;
	#places = $state.raw<Place[]>([]);
	/** Epoch ms when this visit began. */
	#visit = 0;
	#finishing = $state(false);
	/** The row the screen keeps in view: the one last added or flashed. */
	#lastKey = $state<string | null>(null);
	/** The row of the last scan, and how many scans there were. */
	#lastScanKey = $state<string | null>(null);
	#scans = $state(0);
	#undoQuestion = $state.raw<UndoQuestion | null>(null);
	#retryQuestion = $state.raw<RetryQuestion | null>(null);
	/** Goes up with every Destination chosen (a scan, the picker, Clear). */
	#choice = 0;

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

	/** The row to keep in view (#213 M5): the one last added or flashed. */
	get lastRow(): LogRow | null {
		const rows = this.visitRows;
		return rows.find((r) => r.key === this.#lastKey) ?? rows[0] ?? null;
	}

	/** How many codes were scanned, and the last one's row while it has one (#213 M13). */
	get scanned(): { count: number; row: LogRow | null } {
		return {
			count: this.#scans,
			row: this.visitRows.find((r) => r.key === this.#lastScanKey) ?? null,
		};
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

	/** A code is being looked up or an item filed. */
	get busy(): boolean {
		return this.#session.some((r) => r.status === 'looking' || r.status === 'queued');
	}

	/** Done was tapped: the screen shows what the visit did. */
	get finishing(): boolean {
		return this.#finishing;
	}

	/** Where this visit's things went, one group per Destination, latest first. */
	get finishGroups(): FinishGroup[] {
		const groups: FinishGroup[] = [];
		for (const { view, under } of this.#moved()) {
			const key =
				under.kind === 'location'
					? under.id
					: under.kind === 'lend'
						? `lend:${under.borrower.trim().toLowerCase()}`
						: 'gone';
			const found = groups.find((g) => g.key === key);
			if (found) found.rows.push(view);
			else {
				const title =
					under.kind === 'location'
						? this.#nameOf(under)
						: under.kind === 'lend'
							? `Lent to ${under.borrower.trim()}`
							: 'Marked Gone';
				groups.push({ key, title, rows: [view] });
			}
		}
		return groups;
	}

	/** "6 moved to Workbench · 2 not moved · 1 still waiting"; null when there is nothing to say. */
	get finishLine(): string | null {
		const moved = this.#moved().map((m) => m.under);
		const left = this.notMovedCount;
		const parts = [
			moveSummary(moved, (d) => this.#nameOf(d)),
			left ? `${left} not moved` : null,
			this.waitingCount ? `${this.waitingCount} still waiting` : null,
		];
		return parts.filter(Boolean).join(' · ') || null;
	}

	/** Done: show what happened. Nothing is written or forgotten yet. */
	showFinish(): void {
		this.#finishing = true;
		this.#resumed = null;
	}

	/** Back from the finish screen to the visit. */
	backToList(): void {
		this.#finishing = false;
	}

	/**
	 * A new visit from the finish screen, without a Destination. Waiting items come along; rows
	 * not filed stay retriable under "earlier".
	 */
	async nextBox(): Promise<void> {
		await this.#deps.store.setDestination(null);
		const waiting = this.#waiting;
		this.#newVisit();
		this.#waiting = waiting;
	}

	/** Undo everything this visit filed, newest first. */
	async undoAll(): Promise<void> {
		await this.whenIdle();
		const failed: string[] = [];
		let reason = '';
		let wrote = false;
		for (const entry of [...this.#deps.store.moveLog]) {
			if (!this.#inSession(entry.id) || !isLive(entry) || failed.includes(entry.itemId)) continue;
			const result = await this.#deps.store.undo(entry.id);
			if (result.ok) wrote = true;
			else {
				failed.push(entry.itemId);
				reason = result.reason;
			}
		}
		if (wrote) this.#deps.refresh();
		if (failed.length) this.#deps.toast(`${failed.length} not undone: ${reason}`, 'error');
	}

	/**
	 * A collection switch or a logout: forget everything of this visit, and drop whatever is still
	 * in flight. The store is cleared by the caller (`forgetMoves`).
	 */
	reset(): void {
		this.#generation++;
		this.#newVisit();
		this.#earlierIds = [];
		this.#places = [];
		this.#deleted = [];
		this.#from = null;
		this.#turn = Promise.resolve();
		this.#chains.clear();
		this.#wroteSinceRefresh = false;
	}

	#newVisit(): void {
		this.#session = [];
		this.#waiting = [];
		this.#choices = null;
		this.#choiceCode = null;
		this.#choiceRow = null;
		this.#held = [];
		this.#inLine = [];
		this.#resumed = null;
		this.#undoQuestion = null;
		this.#retryQuestion = null;
		this.#finishing = false;
		this.#lastKey = null;
		this.#lastScanKey = null;
		this.#visit = this.#now();
		this.#earlierIds = this.#deps.store.moveLog.map((e) => e.id);
	}

	#now(): number {
		return this.#deps.now?.() ?? Date.now();
	}

	async #refreshPlaces(): Promise<void> {
		const generation = this.#generation;
		try {
			const places = await this.#deps.loadPlaces?.();
			if (places && generation === this.#generation) this.#places = places;
		} catch {
			// Names then stay short unless both ends of a move share one.
		}
	}

	/** This visit's moved rows with where each went. */
	#moved(): { view: LogRow; under: MoveDestination }[] {
		return this.#session.flatMap((row) => {
			const view = this.#view(row);
			return row.under && view.status === 'done' && !view.undone && !view.changedAgain
				? [{ view, under: row.under }]
				: [];
		});
	}

	#nameOf(destination: MoveDestination, other?: Place | null): string {
		if (destination.kind !== 'location') return destinationShort(destination);
		return placeName({ ...destination, path: destination.path ?? [] }, this.#places, other);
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
		const current = this.destination;
		return this.#resumed && current
			? { name: this.#nameOf(current), minutesAgo: this.#resumed.minutesAgo }
			: null;
	}

	/** Keep: the Destination stays, for another hour. */
	async keepDestination(): Promise<void> {
		if (!this.#resumed) return;
		this.#resumed = null;
		const current = this.destination;
		if (current) await this.#deps.store.setDestination($state.snapshot(current));
	}

	/**
	 * A Destination kept from earlier (a reload, a detour) may have been deleted since: then it is
	 * dropped, and said. It stays when that cannot be checked.
	 */
	async checkDestination(): Promise<void> {
		const kept = this.location;
		if (!kept) return;
		const generation = this.#generation;
		const choice = this.#choice;
		try {
			await this.#deps.checkPlace?.(kept.id);
		} catch (error) {
			if (!(error instanceof ApiError && error.status === 404)) return;
			// Another Destination was chosen meanwhile.
			if (generation !== this.#generation || choice !== this.#choice) return;
			if (this.location?.id !== kept.id) return;
			const name = this.#nameOf(this.location);
			this.#resumed = null;
			this.#deleted = [...this.#deleted, kept.id];
			await this.#deps.store.setDestination(null);
			this.#deps.toast(`${name} is not there any more`, 'error');
		}
	}

	async clearDestination(): Promise<void> {
		this.#resumed = null;
		this.#choice++;
		await this.#deps.store.setDestination(null);
	}

	get waitingCount(): number {
		return this.#waiting.length;
	}

	get visitRows(): LogRow[] {
		return this.#session.map((row) => this.#view(row));
	}

	/**
	 * Rows from earlier visits (within their 7 days), newest first. No-op and undone rows are
	 * left out (#213 M16).
	 */
	get earlierRows(): LogRow[] {
		return this.#earlierEntries().map((entry) => this.#viewEntry(entry));
	}

	/** The same rows by the visit they were filed in, newest first. */
	get earlierVisits(): EarlierVisit[] {
		return byVisit(this.#earlierEntries()).map(({ at, entries }) => ({
			at,
			rows: entries.map((entry) => this.#viewEntry(entry)),
		}));
	}

	#earlierEntries(): UndoEntry[] {
		return this.#deps.store.moveLog.filter(
			(entry) =>
				this.#earlierIds.includes(entry.id) &&
				!this.#inSession(entry.id) &&
				entry.status !== 'noop' &&
				!entry.undone
		);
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
	 * This visit's rows with Retry: how many things are not filed, and whether all of them for want
	 * of a connection.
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
		await this.#turn;
		await Promise.all([...this.#chains.values()]);
	}

	openedFrom(path: string | null): void {
		this.#from = path;
	}

	/** A new visit: restore the store and put everything already logged under "earlier". */
	async start(): Promise<void> {
		await this.#deps.store.expireDestination();
		this.#newVisit();
		void this.#refreshPlaces();
		this.#resumed = this.destination
			? { minutesAgo: Math.floor((this.#now() - this.#deps.store.destinationSetAt) / 60_000) }
			: null;
		// Not awaited: scans must not wait for it.
		void this.checkDestination();
	}

	/** The screen was left (tab, Back, a link): only a location is kept, for its hour. */
	async leave(): Promise<void> {
		if (this.destination && !this.location) await this.#deps.store.setDestination(null);
	}

	/** Done: forget the Destination; without a finish screen, say what moved once it is written. */
	async finish(): Promise<void> {
		const said = this.#finishing;
		await this.#deps.store.setDestination(null);
		await this.whenIdle();
		const summary = this.finishLine;
		if (summary && !said) {
			this.#deps.toast(summary, this.notMovedCount ? 'warning' : 'success');
		}
	}

	/** One code from the scan router. Returns what the router does with it. */
	async handleCode(code: ScannedCode): Promise<TaskOutcome> {
		// A scan on the finish screen goes on with the visit.
		this.#finishing = false;
		this.#scans++;
		// A scan before Keep or Clear files as if Keep was tapped.
		void this.keepDestination();
		// The same barcode again: its list is already up.
		if (this.#choices && code.kind === 'barcode' && codeKey(code) === this.#choiceCode) return true;
		return this.#handle(code);
	}

	/**
	 * Show the code's row and start its lookup at once, then apply the answer after the codes
	 * scanned before it. `drained`: a code held while a list was open, taken up again.
	 */
	#handle(code: ScannedCode, drained = false): Promise<TaskOutcome> {
		const generation = this.#generation;
		const row = this.#choices ? null : this.#lookingRow(code);
		if (row) {
			this.#inLine.push(row);
			this.#lastScanKey = row.key;
		}
		const lookup: Promise<Looked> = this.#deps.classify(code).then(
			(found) => ({ found }),
			(error: unknown) => ({ error })
		);
		const turn = this.#turn.then(async () => {
			try {
				const looked = await lookup;
				if (generation !== this.#generation) return 'deferred' as const;
				return await this.#take(code, row, looked, drained);
			} finally {
				this.#inLine = this.#inLine.filter((r) => r !== row);
			}
		});
		this.#turn = turn.catch(() => {});
		return turn;
	}

	#lookingRow(code: ScannedCode): SessionRow {
		return this.#unshift({
			name: codeLabel(code),
			under: this.destination,
			code,
			status: 'looking',
		});
	}

	/** The code's turn: a list is open, held codes go first, or it applies. */
	async #take(
		code: ScannedCode,
		shown: SessionRow | null,
		looked: Looked,
		drained: boolean
	): Promise<TaskOutcome> {
		if (this.#choices) {
			if (shown) this.#drop(shown);
			return this.#answerChoice(code, looked);
		}
		if (!drained && (this.#draining || this.#held.length > 0)) {
			if (shown) this.#drop(shown);
			this.#held = [...this.#held, code];
			void this.#drainHeld();
			return 'deferred';
		}
		return this.#apply(code, shown ?? this.#lookingRow(code), looked);
	}

	/** A listed item's tag is the pick; any other code waits for the list to close. */
	#answerChoice(code: ScannedCode, looked: Looked): TaskOutcome {
		// The same barcode again: its list is already up.
		if (code.kind === 'barcode' && codeKey(code) === this.#choiceCode) return true;
		const found = 'found' in looked ? looked.found : null;
		if (found && 'kind' in found && found.kind === 'item') {
			const { itemId } = found;
			if (this.#choices?.some((match) => match.id === itemId)) {
				this.pick(found);
				this.closeChoices();
				return 'deferred';
			}
		}
		// A failed lookup too: looked up again once the list closes.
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
				const outcome = await this.#handle(code, true);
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

	async #apply(code: ScannedCode, row: SessionRow, looked: Looked): Promise<TaskOutcome> {
		if ('error' in looked) return this.#notLookedUp(row, looked.error);
		const { found } = looked;
		const scanned = row.under;
		if ('notForTask' in found) {
			this.#drop(row);
			return found;
		}
		if (found.kind === 'location') {
			const generation = this.#generation;
			const read = await this.#setLocation(found.locationId);
			if (generation !== this.#generation) return 'deferred';
			const error = this.#lastLocationError;
			const down = isOffline(error) || (error instanceof ApiError && error.status >= 500);
			if (read === 'unread' && down) return this.#notLookedUp(row, error);
			if (read === 'unread') this.#deps.toast('Could not read that location', 'error');
			this.#drop(row);
			if (read !== 'set') return false;
			// The codes scanned after this one go here.
			const here = this.destination;
			for (const later of this.#inLine) {
				if (later === row || !here) continue;
				later.under = { ...here };
				later.choice = this.#choice;
			}
			// Its own earlier scan failed: what was scanned after that one goes here too.
			for (const failed of this.#unfiled(code).reverse()) await this.#retarget(failed);
			await this.#discardUnfiled(code);
			return true;
		}
		await this.#discardUnfiled(code);
		if (found.kind === 'choose') {
			this.#drop(row);
			this.#choices = found.items;
			this.#choiceCode = codeKey(code);
			return true;
		}
		const under = scanned ?? this.destination;
		if (!under) {
			this.#drop(row);
			this.#wait(found);
			return true;
		}
		this.#fill(row, found, under);
		// The next code must not wait for the write: file in the background.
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
	async #setLocation(locationId: string): Promise<'set' | 'gone' | 'unread' | 'stale'> {
		const generation = this.#generation;
		try {
			const { name, path } = await this.#deps.describeLocation(locationId);
			if (generation !== this.#generation) return 'stale';
			this.#resumed = null;
			this.#choice++;
			await this.#deps.store.setDestination({ kind: 'location', id: locationId, name, path });
			const place = { id: locationId, name, path };
			this.#deps.toast(`Destination: ${placeName(place, this.#places)}`, 'success');
			// A location made since the list was read.
			if (!this.#places.some((p) => p.id === locationId)) void this.#refreshPlaces();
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

	/** Make Lend to, Gone or a container item the Destination (all from the picker). */
	async setDestination(destination: SetDestination): Promise<void> {
		this.#resumed = null;
		this.#choice++;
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
		if (result.ok) {
			this.#deps.refresh();
			if (!row) this.#sayUndone(entryId);
		} else if (result.changed) {
			const name = this.#entry(entryId)?.name ?? '';
			this.#undoQuestion = { entryId, name };
		} else this.#deps.toast(result.reason, 'error');
	}

	async undoAnyway(): Promise<void> {
		const question = this.#undoQuestion;
		if (!question) return;
		this.#undoQuestion = null;
		const result = await this.#deps.store.undo(question.entryId);
		if (result.ok) {
			this.#deps.refresh();
			if (!this.#inSession(question.entryId)) this.#sayUndone(question.entryId);
		} else this.#deps.toast(result.reason, 'error');
	}

	/** An undone row leaves the earlier log, so it is said (#213 M16). */
	#sayUndone(entryId: string): void {
		this.#deps.toast(`Undone: ${this.#entry(entryId)?.name ?? ''}`, 'success');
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

	/** This visit's row is retried at once; an earlier visit's only after `retryQuestion`. */
	async retry(key: string): Promise<void> {
		const row = this.#session.find((r) => r.key === key);
		if (row && !row.earlier) return this.#retryNow(key);
		const entry = this.#entry(row?.entryId ?? key);
		if (!entry || !this.#viewEntry(entry).canRetry) return;
		const generation = this.#generation;
		const message = await this.#retryWords(entry);
		if (generation !== this.#generation || message === undefined) return;
		if (message === null) return this.#retryNow(key);
		this.#retryQuestion = { key, message };
	}

	/** The open "File Drill under Attic?" question, or null. */
	get retryQuestion(): RetryQuestion | null {
		return this.#retryQuestion;
	}

	async retryAnyway(): Promise<void> {
		const question = this.#retryQuestion;
		if (!question) return;
		this.#retryQuestion = null;
		await this.#retryNow(question.key);
	}

	cancelRetry(): void {
		this.#retryQuestion = null;
	}

	/**
	 * What retrying the entry would do, as a question. Null: nothing would be written or switched,
	 * so there is nothing to ask. Undefined: the code could not be looked up (said here).
	 */
	async #retryWords(entry: UndoEntry): Promise<string | null | undefined> {
		let name = entry.name;
		if (entry.code) {
			let found: MoveCode;
			try {
				found = await this.#deps.classify(entry.code);
			} catch (error) {
				this.#deps.toast(errorMessage(error, 'Lookup failed'), 'error');
				return undefined;
			}
			if ('notForTask' in found) return null;
			if (found.kind === 'location') {
				try {
					const place = await this.#deps.describeLocation(found.locationId);
					const words = placeName({ id: found.locationId, ...place }, this.#places);
					return `Make ${words} the Destination?`;
				} catch (error) {
					if (error instanceof ApiError && error.status === 404) return null;
					this.#deps.toast('Could not read that location', 'error');
					return undefined;
				}
			}
			if (found.kind === 'item') name = found.name;
		}
		const under = isMoveDestination(entry.under) ? entry.under : this.destination;
		if (!under) return null;
		if (under.kind === 'lend') return `Lend ${name} to ${under.borrower.trim()}?`;
		if (under.kind === 'gone') return `Mark ${name} Gone?`;
		return `File ${name} under ${this.#nameOf(under)}?`;
	}

	async #retryNow(key: string): Promise<void> {
		const written = await this.#retry(key);
		await written.done;
	}

	/**
	 * Retry every row of this visit that has Retry, oldest first, so a location scanned in between
	 * applies.
	 */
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
			scan: entry.scan ?? 0,
			choice: entry.choice ?? 0,
			earlier: true,
		});
	}

	async #lookUpAgain(row: SessionRow): Promise<{ done?: Promise<unknown> }> {
		const code = row.code!;
		row.status = 'looking';
		const generation = this.#generation;
		let found: MoveCode;
		try {
			found = await this.#deps.classify(code);
		} catch (error) {
			if (generation === this.#generation) await this.#notLookedUp(row, error, false);
			return {};
		}
		if (generation !== this.#generation) return {};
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
			const entry = row.entryId ? this.#entry(row.entryId) : undefined;
			if (read === 'set' && entry) await this.#retarget(entry);
			await this.#forget(row);
			return {};
		}
		if (found.kind === 'choose') {
			row.status = 'failed';
			this.#choices = found.items;
			this.#choiceCode = codeKey(code);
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
	 * A location scan that failed, looked up late or scanned again: what was scanned after it in
	 * the same visit and is still unfiled goes to the location, up to the next Destination chosen.
	 */
	async #retarget(location: UndoEntry): Promise<void> {
		const under = this.destination;
		const log = this.#deps.store.moveLog;
		const at = log.findIndex((e) => e.id === location.id);
		if (!under || at < 0) return;
		const before = isMoveDestination(location.under) ? location.under : null;
		const same = (other: MoveDestination | null) =>
			before && other ? sameDestination(before, other) : before === other;
		for (const entry of log.slice(0, at)) {
			if (entry.status !== 'failed' || entry.final) continue;
			if (entry.visit !== location.visit || entry.choice !== location.choice) continue;
			// A write scanned earlier can settle later.
			if ((entry.scan ?? 0) < (location.scan ?? 0)) continue;
			if (!same(isMoveDestination(entry.under) ? entry.under : null)) continue;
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
		if (!row.entryId) await this.#discardUnfiled(row.code!);
		await this.#settle(row, { status: 'failed', label: '', reason: row.reason });
		return 'deferred';
	}

	/** The stored rows still holding this very code, newest first. */
	#unfiled(code: ScannedCode): UndoEntry[] {
		const key = codeKey(code);
		return this.#deps.store.moveLog.filter((e) => e.code && codeKey(e.code) === key);
	}

	/** Earlier failed rows of this very code say nothing any more. */
	async #discardUnfiled(code: ScannedCode): Promise<void> {
		for (const { id } of this.#unfiled(code)) {
			this.#session = this.#session.filter((r) => r.entryId !== id);
			await this.#deps.store.remove(id);
		}
	}

	#unshift(
		fields: Partial<SessionRow> & Pick<SessionRow, 'name' | 'under' | 'status'>
	): SessionRow {
		const scan = ++this.#seq;
		const key = `row-${scan}`;
		this.#lastKey = key;
		this.#session = [
			{
				key,
				itemId: '',
				photoId: null,
				code: null,
				label: '',
				highlight: false,
				reason: '',
				offline: false,
				entryId: null,
				repeat: null,
				scan,
				choice: this.#choice,
				earlier: false,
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
		const generation = this.#generation;
		const run = previous.then(() => this.#run(row, generation));
		this.#chains.set(
			row.itemId,
			run.then(() => {})
		);
		return run;
	}

	async #run(row: SessionRow, generation: number): Promise<ScanSignal> {
		try {
			// Scanned in another collection: nothing is written.
			if (generation !== this.#generation) return 'failed';
			const outcome = await this.#deps.fileUnder(row.itemId, row.under!);
			if (generation !== this.#generation) return 'failed';
			if (outcome.kind === 'failed') {
				row.reason = outcome.reason;
				row.offline = outcome.offline ?? false;
				await this.#settle(row, {
					status: 'failed',
					reason: outcome.reason,
					label: '',
					final: outcome.final,
				});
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
					if (this.#lastKey === row.key) this.#lastKey = standing.key;
					if (this.#lastScanKey === row.key) this.#lastScanKey = standing.key;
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
			'status' | 'reason' | 'label' | 'highlight' | 'snapshot' | 'origin' | 'inside' | 'final'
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
			final: false,
			reason: '',
			scan: row.scan,
			choice: row.choice,
			...outcome,
		};
		if (row.entryId) {
			await this.#deps.store.update(row.entryId, fields);
		} else {
			row.entryId = (await this.#deps.store.add('move', { ...fields, visit: this.#visit })).id;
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
		if (row.status !== 'failed' || this.#hasNewer(row)) return false;
		return !(row.entryId && this.#entry(row.entryId)?.final);
	}

	#retriable(): (LogRow & { offline: boolean })[] {
		return this.visitRows
			.filter((r) => r.canRetry && !this.#session.find((s) => s.key === r.key)?.earlier)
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
				destination: row.under ? this.#nameOf(row.under) : '',
				kind: row.under?.kind ?? null,
				origin: null,
				inside: 0,
				repeat: null,
				status: row.status,
				label: row.label,
				highlight: row.highlight,
				reason: row.reason,
				retired: false,
				final: false,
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
		const under = isMoveDestination(entry.under) ? entry.under : null;
		// Both ends of a move are named, so a shared name gets its parent (#213 M9).
		const fromId = entry.snapshot?.before.entity?.parentId;
		const from = entry.origin ? this.#places.find((p) => p.id === fromId) : undefined;
		const to =
			under?.kind === 'location' ? { ...under, path: under.path ?? [] } : (null as Place | null);
		return {
			key: entry.id,
			itemId: entry.itemId,
			name: entry.name,
			photoId: entry.photoId,
			destination: under ? this.#nameOf(under, from) : (entry.destination ?? ''),
			kind: under?.kind ?? null,
			origin: from ? placeName(from, this.#places, to) : (entry.origin ?? null),
			inside: entry.inside ?? 0,
			repeat: null,
			status,
			label: entry.label,
			highlight: entry.highlight ?? false,
			reason: entry.reason ?? '',
			retired,
			final: entry.final ?? false,
			undone: entry.undone,
			changedAgain,
			canUndo: isLive(entry) && !changedAgain,
			canRetry: status === 'failed' && !retired && !entry.final,
		};
	}
}
