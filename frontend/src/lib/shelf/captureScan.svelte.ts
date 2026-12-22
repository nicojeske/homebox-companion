/**
 * What Capture does with a scanned code (spec #46, ticket #168), as the task table says:
 *
 * - **Location code**: changes the shelf location (toast with Undo).
 * - **Spare asset tag**: sets the marked tile's number. A rescan replaces it (toast old -> new,
 *   Undo).
 * - **Tag held by an item**: blocked (`notice`, "Already on <item>", Open that item, Move tag
 *   here). Move tag here sets the number and records `moveFrom`; nothing is written to the old
 *   holder before Submit all.
 * - **Tag held by another tile or a card**: "Already on tile 4 · Move here" moves it within the
 *   session.
 * - **Refused tags** (999-000 and up, at or above the Next tag number): Scanning everywhere's words.
 * - **Product barcode**: stored on the marked tile, confirmed by a toast with Undo.
 *
 * Each says what it did on the open camera's card (`show`); a refusal through `warn`.
 *
 * Everything lands in the session record. `shelfCode.ts` decides what a code is; this applies it.
 */
import type { HolderRef } from '$lib/api/entities';
import type { ScanResultCard } from '$lib/scan/camera/cameraResult.svelte';
import type { TaskOutcome } from '$lib/scan/router.svelte';
import type { ShelfCodeLookups } from '$lib/scan/shelfCode';
import type { ShelfSessionRecord, ShelfTileRecord } from '$lib/services/shelfSessionStore';
import { clearNumber, placeOf, rememberNumber } from './numbers';
import { isOpenTile, markedTile } from './tiles';
import type { ScannedCode } from '$lib/utils/scanCode';
import { ShelfScanDispatch, type ShelfScanNotice } from './scanDispatch.svelte';

export type CaptureNotice = ShelfScanNotice;

export interface CaptureScanDeps {
	lookups: Omit<ShelfCodeLookups, 'heldInSession'>;
	/** The session: its record (null while none) and the one way to change it. */
	record(): ShelfSessionRecord | null;
	update(change: (record: ShelfSessionRecord) => void): void;
	setLocation(id: string): Promise<void>;
	/** The shelf's location now. */
	location(): string | null;
	/** The full path of a location, undefined when Homebox has no such location. */
	pathOf(id: string): string | undefined;
	/** Tell the person; `undo` puts it back as it was. */
	notify(message: string, undo?: () => void): void;
	/** A refusal or block: on the camera's card or as a toast. */
	warn(message: string): void;
	/** The open camera's card: what the scan did. Null when no camera shows it. */
	show: ScanResultCard['show'];
}

type TileScanFields = Pick<ShelfTileRecord, 'id' | 'number' | 'barcode' | 'moveFrom'>;

export class CaptureScan {
	readonly #dispatch: ShelfScanDispatch;

	constructor(private readonly deps: CaptureScanDeps) {
		this.#dispatch = new ShelfScanDispatch({
			lookups: deps.lookups,
			record: () => deps.record(),
			markedId: () => this.#marked()?.id ?? null,
			location: (id) => this.#location(id),
			barcode: (gtin) => this.#barcode(gtin),
			number: (assetId, from) => this.#number(assetId, from),
			moveHere: (notice) => this.#moveHere(notice),
			warn: (message) => deps.warn(message),
		});
	}

	/** Why the last tag did not go on: the block (with its buttons) or the refusal. */
	get notice(): CaptureNotice | null {
		return this.#dispatch.notice;
	}

	clearNotice(): void {
		this.#dispatch.clearNotice();
	}

	onCode(code: ScannedCode): Promise<TaskOutcome> {
		return this.#dispatch.onCode(code);
	}

	/** Move tag here: the blocked tag goes on the marked tile; the old holder changes on Submit all. */
	moveTagHere(): void {
		this.#dispatch.moveTagHere();
	}

	/** Move here: the tag leaves the other tile or card and goes on the marked tile. */
	moveHere(): void {
		this.#dispatch.moveHere();
	}

	#moveHere(notice: Extract<CaptureNotice, { kind: 'heldInSession' }>): void {
		const record = this.deps.record();
		const marked = this.#needMarked();
		if (!record || !marked) return;
		const before = this.#save(marked);
		const giveBack = rememberNumber(record, notice.holderId);
		const from = placeOf(record, notice.holderId);
		this.deps.update((r) => {
			const mine = r.tiles.find((t) => t.id === marked.id);
			if (!mine) return;
			mine.moveFrom = clearNumber(r, notice.holderId);
			mine.number = notice.assetId;
		});
		this.deps.notify(
			`${notice.assetId} moved from ${from} to tile ${this.#position(marked.id)}`,
			() => {
				this.#restore(before);
				this.deps.update(giveBack);
			}
		);
	}

	#tiles(): ShelfTileRecord[] {
		return this.deps.record()?.tiles ?? [];
	}

	#marked(): ShelfTileRecord | null {
		const record = this.deps.record();
		return record && markedTile(record);
	}

	#position(tileId: string): number {
		return this.#tiles().findIndex((t) => t.id === tileId) + 1;
	}

	/** The scan-set fields of a tile, so Undo puts back only those (not photos added since). */
	#save(t: ShelfTileRecord): TileScanFields {
		return { id: t.id, number: t.number, barcode: t.barcode, moveFrom: t.moveFrom ?? null };
	}

	/** Undo. A tile read since gave its codes to its card: it says so and changes nothing. */
	#restore({ id, ...fields }: TileScanFields): void {
		const tile = this.#tiles().find((t) => t.id === id);
		if (!tile) return;
		if (!isOpenTile(tile)) {
			this.deps.warn(`Tile ${this.#position(id)} was read since: change it on its card`);
			return;
		}
		this.deps.update((r) => {
			const now = r.tiles.find((t) => t.id === id);
			if (now) Object.assign(now, fields);
		});
	}

	async #location(locationId: string): Promise<TaskOutcome> {
		const path = this.deps.pathOf(locationId);
		if (path === undefined) return { notForTask: 'That is not a location in Homebox' };
		const before = this.deps.location();
		this.deps.show({ tone: 'ok', text: `Location: ${path}` });
		if (before === locationId) return true;
		await this.deps.setLocation(locationId);
		const beforePath = before ? this.deps.pathOf(before) : undefined;
		this.deps.notify(
			beforePath ? `Location: ${beforePath} → ${path}` : `Location: ${path}`,
			before ? () => void this.deps.setLocation(before) : undefined
		);
		return true;
	}

	/** The marked tile, or a toast and a failed scan when there is none. */
	#needMarked(): ShelfTileRecord | null {
		const marked = this.#marked();
		if (!marked) this.deps.warn('Take a photo first: a scan goes on a tile not read yet');
		return marked;
	}

	#number(assetId: string, from: HolderRef | null = null): TaskOutcome {
		const marked = this.#needMarked();
		if (!marked) return false;
		const before = marked.number;
		const saved = this.#save(marked);
		const id = marked.id;
		this.deps.update((r) => {
			const tile = r.tiles.find((t) => t.id === id);
			if (!tile) return;
			tile.number = assetId;
			tile.moveFrom = from ? { id: from.id, name: from.name, isLocation: from.isLocation } : null;
		});
		this.deps.show({ tone: 'ok', text: `Tag ${assetId} set on tile ${this.#position(id)}` });
		if (before && before !== assetId) {
			this.deps.notify(`Tile ${this.#position(id)} tag: ${before} → ${assetId}`, () =>
				this.#restore(saved)
			);
		}
		return true;
	}

	#barcode(gtin: string): TaskOutcome {
		const marked = this.#needMarked();
		if (!marked) return false;
		const before = marked.barcode;
		const shown = this.deps.show({
			tone: 'ok',
			text: `Barcode ${gtin} set on tile ${this.#position(marked.id)}`,
		});
		if (before === gtin) return true;
		const saved = this.#save(marked);
		const id = marked.id;
		this.deps.update((r) => {
			const tile = r.tiles.find((t) => t.id === id);
			if (tile) tile.barcode = gtin;
		});
		// The first one is confirmed too, unless the camera's card just did: nothing was replaced.
		if (!before && shown) return true;
		const change = before ? `${before} → ${gtin}` : gtin;
		this.deps.notify(`Tile ${this.#position(id)} product barcode: ${change}`, () =>
			this.#restore(saved)
		);
		return true;
	}
}
