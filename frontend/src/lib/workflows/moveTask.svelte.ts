/**
 * The Move task's state (spec #44): the Destination, the log of filed items and the writes
 * behind it. The page is a thin view; scans reach `handleCode` through the scan router.
 *
 * A scanned item becomes a row at once (queued, spinning) and is filed in the background through
 * the Destination writer under the Destination at scan time, so changing the Destination later
 * never touches it. The outcome is a done row (held in the undo store, so Undo and the next
 * visit's "earlier" log work), a grey no-op row ("already here", nothing written) or a failed row
 * (reason, Retry). A no-op scan of an item this visit already filed there leaves no row of its
 * own: the row it has flashes (`#standingRow`). Every settled row is held in the undo store (so the log survives a reload); only
 * an item's newest live row can be undone (`#changedAgain`). Items scanned before a Destination
 * wait in memory (`#waiting`) and are filed once one is set. Items come from scans, from Add by
 * name and from the list of a barcode several items carry (`choices`), all through `fileItem`.
 */
import type { BarcodeMatch } from '$lib/api/barcode';
import { ApiError } from '$lib/api/client';
import { moveSummary, recentLocations, type RecentLocation } from '$lib/move/history';
import type { ScannedCode } from '$lib/utils/scanCode';
import { safeReturnTo } from '$lib/navigation/returnTo';
import type { MoveCode } from '$lib/scan/moveCode';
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
	/** The name of the place it was filed under ("Garage"). */
	destination: string;
	/** The place a moved item came from; null when it kept its place or that isn't known. */
	origin: string | null;
	/** How many things went along inside a moved item. */
	inside: number;
	/** Scanned again with nothing left to do: what to say, and how often (each time flashes). */
	repeat: { label: string; times: number } | null;
	status: 'queued' | 'done' | 'noop' | 'failed';
	/** "moved", "returned from Jonas and moved", "already here"... */
	label: string;
	/** The label is brass (the change ends or switches a loan, or brings an item back). */
	highlight: boolean;
	/** Why a write failed (status failed). */
	reason: string;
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
	itemId: string;
	name: string;
	photoId: string | null;
	/** The Destination the row was filed under (Retry writes to this one). */
	under: MoveDestination;
	status: LogRow['status'];
	label: string;
	highlight: boolean;
	reason: string;
	entryId: string | null;
	repeat: LogRow['repeat'];
}

const HOME = '/';

/** A row that wrote something and has not been undone. */
const isLive = (entry: UndoEntry): boolean => (entry.status ?? 'done') === 'done' && !entry.undone;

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

	closeChoices(): void {
		this.#choices = null;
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

	/** Rows of this visit that are filed and not undone. */
	get doneCount(): number {
		return this.visitRows.filter((r) => r.status === 'done' && !r.undone).length;
	}

	/** Undo last is on while some row still has Undo. */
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
		this.#earlierIds = this.#deps.store.moveLog.map((e) => e.id);
	}

	/** The screen was left (tab, Back, a link): only a location is kept, for its hour. */
	async leave(): Promise<void> {
		if (this.destination && !this.location) await this.#deps.store.setDestination(null);
	}

	/** Done: forget the Destination, then say what this visit moved once its writes are through. */
	async finish(): Promise<void> {
		await this.#deps.store.setDestination(null);
		await this.whenIdle();
		const moved = this.#session.filter((row) => {
			const view = this.#view(row);
			return view.status === 'done' && !view.undone && !view.changedAgain;
		});
		const summary = moveSummary(moved.map((row) => row.under));
		if (summary) this.#deps.toast(summary, 'success');
	}

	/** One code from the scan router. Returns what the router does with it. */
	async handleCode(code: ScannedCode): Promise<boolean | { notForTask: string | null }> {
		if (this.#choices) {
			this.#deps.toast('Pick an item from the list first', 'warning');
			return false;
		}
		const found = await this.#deps.classify(code);
		if ('notForTask' in found) return found;
		if (found.kind === 'location') return this.setLocation(found.locationId);
		if (found.kind === 'choose') this.#choices = found.items;
		else this.fileItem(found);
		return true;
	}

	/** Make a location the Destination (a scan or the picker); toasts "Destination: Garage". */
	async setLocation(locationId: string): Promise<boolean> {
		try {
			const { name, path } = await this.#deps.describeLocation(locationId);
			await this.#deps.store.setDestination({ kind: 'location', id: locationId, name, path });
			this.#deps.toast(`Destination: ${name}`, 'success');
			this.#fileWaiting();
			return true;
		} catch (error) {
			const gone = error instanceof ApiError && error.status === 404;
			const name = this.recentLocations.find((l) => l.id === locationId)?.name;
			if (gone) this.#deleted = [...this.#deleted, locationId];
			this.#deps.toast(
				gone ? `${name ?? 'That location'} is not there any more` : 'Could not read that location',
				'error'
			);
			return false;
		}
	}

	/** Make Lend to a Borrower or Gone for a reason the Destination (the picker's other tabs). */
	async setDestination(destination: Exclude<MoveDestination, LocationDestination>): Promise<void> {
		await this.#deps.store.setDestination(destination);
		this.#fileWaiting();
	}

	/** File an item under the Destination, or keep it waiting while there is none. */
	fileItem({ itemId, name, photoId }: FiledItem): void {
		const under = this.destination;
		if (under) this.#file({ itemId, name, photoId }, under);
		else if (!this.#waiting.some((w) => w.itemId === itemId)) {
			this.#waiting = [{ key: `wait-${++this.#seq}`, itemId, name, photoId }, ...this.#waiting];
		}
	}

	/** Take a waiting item off the list. Nothing was written, so there is nothing to undo. */
	removeWaiting(key: string): void {
		this.#waiting = this.#waiting.filter((w) => w.key !== key);
	}

	async undo(key: string): Promise<void> {
		const entryId = this.#session.find((r) => r.key === key)?.entryId ?? key;
		const result = await this.#deps.store.undo(entryId);
		if (result.ok) this.#deps.refresh();
		else this.#deps.toast(result.reason, 'error');
	}

	/** Undo the newest row that still has Undo (grey, no-op, failed and undone rows are skipped). */
	async undoLast(): Promise<void> {
		const entry = this.#undoLastEntry();
		if (entry) await this.undo(entry.id);
	}

	async retry(key: string): Promise<void> {
		let row = this.#session.find((r) => r.key === key);
		if (!row) {
			// A failed row from an earlier visit is retried as part of this one.
			const entry = this.#deps.store.moveLog.find((e) => e.id === key);
			if (entry?.status !== 'failed' || !entry.under) return;
			const under = entry.under;
			if (!isMoveDestination(under)) return;
			row = {
				key: `row-${++this.#seq}`,
				itemId: entry.itemId,
				name: entry.name,
				photoId: entry.photoId,
				under,
				status: 'failed',
				label: '',
				highlight: false,
				reason: entry.reason ?? '',
				entryId: entry.id,
				repeat: null,
			};
			this.#session = [row, ...this.#session];
			row = this.#session[0];
		}
		if (row.status !== 'failed') return;
		row.status = 'queued';
		row.reason = '';
		await this.#write(row);
	}

	/** The first Destination takes everything waiting, in scan order (oldest first). */
	#fileWaiting(): void {
		const under = this.destination;
		if (!under) return;
		const waiting = [...this.#waiting].reverse();
		this.#waiting = [];
		for (const w of waiting) this.#file(w, under);
	}

	#file(item: FiledItem, under: MoveDestination): void {
		const row: SessionRow = {
			key: `row-${++this.#seq}`,
			itemId: item.itemId,
			name: item.name,
			photoId: item.photoId,
			under: { ...under },
			status: 'queued',
			label: '',
			highlight: false,
			reason: '',
			entryId: null,
			repeat: null,
		};
		this.#session = [row, ...this.#session];
		// The router waits for onCode before the next code: file in the background.
		void this.#write(this.#session[0]);
	}

	/** Write one row, one at a time per item so a repeat scan sees the first write. */
	#write(row: SessionRow): Promise<void> {
		this.#pending++;
		const previous = this.#chains.get(row.itemId) ?? Promise.resolve();
		const run = previous.then(() => this.#run(row));
		this.#chains.set(row.itemId, run);
		return run;
	}

	async #run(row: SessionRow): Promise<void> {
		try {
			const outcome = await this.#deps.fileUnder(row.itemId, row.under);
			if (outcome.kind === 'failed') {
				row.reason = outcome.reason;
				await this.#settle(row, { status: 'failed', reason: outcome.reason, label: '' });
				row.status = 'failed';
				return;
			}
			row.name = outcome.name;
			row.photoId = outcome.photoId;
			row.label = outcome.label;
			if (outcome.kind === 'noop') {
				const standing = row.entryId ? undefined : this.#standingRow(row);
				if (standing) {
					standing.repeat = { label: outcome.label, times: (standing.repeat?.times ?? 0) + 1 };
					this.#session = this.#session.filter((r) => r.key !== row.key);
					return;
				}
				await this.#settle(row, { status: 'noop', label: outcome.label });
				row.status = 'noop';
				return;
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
			destination: destinationShort(row.under),
			under: $state.snapshot(row.under) as Destination,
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
	 * row that is done (not undone) or a no-op, when it was filed under the same Destination.
	 */
	#standingRow(row: SessionRow): SessionRow | undefined {
		const newest = this.#session.find((r) => {
			if (r.key === row.key || r.itemId !== row.itemId) return false;
			const { status, undone } = this.#view(r);
			return status === 'noop' || (status === 'done' && !undone);
		});
		return newest && sameDestination(newest.under, row.under) ? newest : undefined;
	}

	#inSession(entryId: string): boolean {
		return this.#session.some((r) => r.entryId === entryId);
	}

	/** A done, live row of the same item sits above this one (newer) in the log. */
	#changedAgain(entry: UndoEntry): boolean {
		const log = this.#deps.store.moveLog;
		const at = log.indexOf(entry);
		return log.slice(0, at).some((e) => e.itemId === entry.itemId && isLive(e));
	}

	#undoLastEntry(): UndoEntry | undefined {
		return this.#deps.store.moveLog.find((e) => isLive(e) && !this.#changedAgain(e));
	}

	#view(row: SessionRow): LogRow {
		const entry = row.entryId ? this.#deps.store.moveLog.find((e) => e.id === row.entryId) : null;
		if (!entry || row.status === 'queued') {
			return {
				key: row.key,
				itemId: row.itemId,
				name: row.name,
				photoId: row.photoId,
				destination: destinationShort(row.under),
				origin: null,
				inside: 0,
				repeat: null,
				status: row.status,
				label: row.label,
				highlight: row.highlight,
				reason: row.reason,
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
		return {
			key: entry.id,
			itemId: entry.itemId,
			name: entry.name,
			photoId: entry.photoId,
			destination: entry.destination ?? '',
			origin: entry.origin ?? null,
			inside: entry.inside ?? 0,
			repeat: null,
			status,
			label: entry.label,
			highlight: entry.highlight ?? false,
			reason: entry.reason ?? '',
			undone: entry.undone,
			changedAgain,
			canUndo: isLive(entry) && !changedAgain,
			canRetry: status === 'failed',
		};
	}
}
