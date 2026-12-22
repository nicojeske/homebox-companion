/**
 * What Capture does with a scanned code (spec #46, ticket #168), as the task table says:
 *
 * - **Location code**: changes the shelf location (toast with Undo).
 * - **Spare asset tag**: sets the marked tile's number. A rescan replaces it (toast old -> new,
 *   Undo).
 * - **Tag held by an item**: blocked (`notice`, "Already on <item>", Open that item, Move tag
 *   here). Move tag here sets the number and records `moveFrom`; nothing is written to the old
 *   holder before Submit all.
 * - **Tag held by another tile**: "Already on tile 4 · Move here" moves it within the list.
 * - **Refused tags** (999-000 and up, at or above the Next tag number): Scanning everywhere's words.
 * - **Product barcode**: stored on the marked tile; a rescan replaces with a toast and Undo.
 *
 * Everything lands in the session record. `shelfCode.ts` decides what a code is; this applies it.
 */
import type { HolderRef } from '$lib/api/entities';
import type { TaskOutcome } from '$lib/scan/router.svelte';
import { classifyShelfCode, type ShelfCodeLookups } from '$lib/scan/shelfCode';
import type { ShelfSessionRecord, ShelfTileRecord } from '$lib/services/shelfSessionStore';
import type { ScannedCode } from '$lib/utils/scanCode';

export type CaptureNotice =
	| { kind: 'held'; assetId: string; holder: HolderRef }
	| { kind: 'heldInSession'; assetId: string; holderId: string; position: number }
	| { kind: 'refused'; message: string };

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
	/** A refusal or block, as a toast (the notice under the grid is out of sight in the camera). */
	warn(message: string): void;
}

type TileScanFields = Pick<ShelfTileRecord, 'id' | 'number' | 'barcode' | 'moveFrom'>;

export class CaptureScan {
	#notice = $state<CaptureNotice | null>(null);

	constructor(private readonly deps: CaptureScanDeps) {}

	/** Why the last tag did not go on: the block (with its buttons) or the refusal. */
	get notice(): CaptureNotice | null {
		return this.#notice;
	}

	clearNotice(): void {
		this.#notice = null;
	}

	async onCode(code: ScannedCode): Promise<TaskOutcome> {
		const found = await classifyShelfCode(code, {
			...this.deps.lookups,
			heldInSession: (assetId) => this.#heldByOther(assetId),
		});
		if ('notForTask' in found) return found;
		switch (found.kind) {
			case 'location':
				return this.#location(found.locationId);
			case 'barcode':
				return this.#barcode(found.gtin);
			case 'spare':
				this.#notice = null;
				return this.#number(found.assetId);
			case 'held':
				this.#notice = { kind: 'held', assetId: found.assetId, holder: found.holder };
				this.deps.warn(`Already on ${found.holder.name}`);
				return false;
			case 'heldInSession': {
				const position = this.#position(found.holderId);
				this.#notice = { ...found, position };
				this.deps.warn(`Already on tile ${position}`);
				return false;
			}
			case 'refused':
				this.#notice = { kind: 'refused', message: found.message };
				this.deps.warn(found.message);
				return false;
		}
	}

	/** Move tag here: the blocked tag goes on the marked tile; the old holder changes on Submit all. */
	moveTagHere(): void {
		const notice = this.#notice;
		if (notice?.kind !== 'held') return;
		this.#notice = null;
		this.#number(notice.assetId, notice.holder);
	}

	/** Move here: the tag leaves the other tile and goes on the marked one. */
	moveHere(): void {
		const notice = this.#notice;
		if (notice?.kind !== 'heldInSession') return;
		this.#notice = null;
		const marked = this.#marked();
		if (!marked) return;
		const snapshot = this.#snapshot();
		const from = this.#position(notice.holderId);
		this.deps.update((r) => {
			const other = r.tiles.find((t) => t.id === notice.holderId);
			const mine = r.tiles.find((t) => t.id === marked.id);
			if (!other || !mine) return;
			mine.number = other.number;
			mine.moveFrom = other.moveFrom ?? null;
			other.number = null;
			other.moveFrom = null;
		});
		this.deps.notify(
			`${notice.assetId} moved from tile ${from} to tile ${this.#position(marked.id)}`,
			() => this.#restore(snapshot)
		);
	}

	#tiles(): ShelfTileRecord[] {
		return this.deps.record()?.tiles ?? [];
	}

	#marked(): ShelfTileRecord | null {
		const id = this.deps.record()?.marks.tile;
		return this.#tiles().find((t) => t.id === id && t.kind === 'one') ?? null;
	}

	#position(tileId: string): number {
		return this.#tiles().findIndex((t) => t.id === tileId) + 1;
	}

	#heldByOther(assetId: string): string | null {
		const marked = this.#marked();
		return this.#tiles().find((t) => t.number === assetId && t.id !== marked?.id)?.id ?? null;
	}

	/** The scan-set fields of every tile, so Undo puts back only those (not photos added since). */
	#snapshot(): TileScanFields[] {
		return this.#tiles().map((t) => ({
			id: t.id,
			number: t.number,
			barcode: t.barcode,
			moveFrom: t.moveFrom ?? null,
		}));
	}

	#restore(saved: TileScanFields[]): void {
		this.deps.update((r) => {
			for (const { id, ...fields } of saved) {
				const tile = r.tiles.find((t) => t.id === id);
				if (tile) Object.assign(tile, fields);
			}
		});
	}

	async #location(locationId: string): Promise<TaskOutcome> {
		const path = this.deps.pathOf(locationId);
		if (path === undefined) return { notForTask: 'That is not a location in Homebox' };
		const before = this.deps.location();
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
		if (!marked) this.deps.warn('Take a photo first: a scan goes on the marked tile');
		return marked;
	}

	#number(assetId: string, from: HolderRef | null = null): TaskOutcome {
		const marked = this.#needMarked();
		if (!marked) return false;
		const before = marked.number;
		const snapshot = this.#snapshot();
		const id = marked.id;
		this.deps.update((r) => {
			const tile = r.tiles.find((t) => t.id === id);
			if (!tile) return;
			tile.number = assetId;
			tile.moveFrom = from ? { id: from.id, name: from.name, isLocation: from.isLocation } : null;
		});
		if (before && before !== assetId) {
			this.deps.notify(`Tile ${this.#position(id)} tag: ${before} → ${assetId}`, () =>
				this.#restore(snapshot)
			);
		}
		return true;
	}

	#barcode(gtin: string): TaskOutcome {
		const marked = this.#needMarked();
		if (!marked) return false;
		const before = marked.barcode;
		if (before === gtin) return true;
		const snapshot = this.#snapshot();
		const id = marked.id;
		this.deps.update((r) => {
			const tile = r.tiles.find((t) => t.id === id);
			if (tile) tile.barcode = gtin;
		});
		if (before) {
			this.deps.notify(`Tile ${this.#position(id)} product barcode: ${before} → ${gtin}`, () =>
				this.#restore(snapshot)
			);
		}
		return true;
	}
}
