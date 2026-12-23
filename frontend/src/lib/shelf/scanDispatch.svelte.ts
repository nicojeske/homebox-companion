/**
 * What both shelf steps do with a scanned code, once (spec #46): Capture's tiles and Review's
 * cards differ only in what a location, a number or a barcode lands on. This classifies the code
 * (`shelfCode.ts`), keeps the block the last scan left (a tag held by an item, by any other tile or
 * card of the session, or refused) with its Move buttons, and hands everything else to the step's
 * `target`.
 */
import type { HolderRef } from '$lib/api/entities';
import type { TaskOutcome } from '$lib/scan/router.svelte';
import { classifyShelfCode, type ShelfCodeLookups } from '$lib/scan/shelfCode';
import { ANSWER_FIRST } from '$lib/scan/task';
import type { ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import type { ScannedCode } from '$lib/utils/scanCode';
import { isAdded, numberHolder, placeOf } from './numbers';

export type ShelfScanNotice =
	| { kind: 'held'; assetId: string; holder: HolderRef }
	/** `place`: "tile 4", "card 4". No Move here for a tag an "already have it" entry gives its item. */
	| {
			kind: 'heldInSession';
			assetId: string;
			holderId: string;
			place: string;
			canMove: boolean;
	  }
	| { kind: 'refused'; message: string };

/** What a step puts a scanned code on: its tiles or its cards. */
export interface ShelfScanTarget {
	lookups: Omit<ShelfCodeLookups, 'heldInSession'>;
	record(): ShelfSessionRecord | null;
	/** The marked tile or card. */
	markedId(): string | null;
	location(locationId: string): TaskOutcome | Promise<TaskOutcome>;
	barcode(gtin: string): TaskOutcome;
	/** The number goes on the marked tile or card; `from` is the item it moves from (Move tag here). */
	number(assetId: string, from: HolderRef | null): TaskOutcome;
	/** Move here: the number leaves the other tile or card and goes on the marked one. */
	moveHere(notice: Extract<ShelfScanNotice, { kind: 'heldInSession' }>): void;
	warn(message: string): void;
	/** A sheet asks about one of the things a scan would change: scans are refused until it is answered. */
	asking?(): boolean;
}

export class ShelfScanDispatch {
	#notice = $state<ShelfScanNotice | null>(null);

	constructor(private readonly target: ShelfScanTarget) {}

	/** Why the last tag did not go on: the block (with its buttons) or the refusal. */
	get notice(): ShelfScanNotice | null {
		return this.#notice;
	}

	clearNotice(): void {
		this.#notice = null;
	}

	async onCode(code: ScannedCode): Promise<TaskOutcome> {
		const { target } = this;
		if (target.asking?.()) return this.#answerFirst();
		const found = await classifyShelfCode(code, {
			...target.lookups,
			heldInSession: (assetId) => this.#heldByOther(assetId),
		});
		// It may have opened while Homebox was asked.
		if (target.asking?.()) return this.#answerFirst();
		if ('notForTask' in found) return found;
		switch (found.kind) {
			case 'location':
				return target.location(found.locationId);
			case 'barcode':
				return target.barcode(found.gtin);
			case 'spare':
				this.#notice = null;
				return target.number(found.assetId, null);
			case 'held':
				this.#notice = { kind: 'held', assetId: found.assetId, holder: found.holder };
				target.warn(`Already on ${found.holder.name}`);
				return false;
			case 'heldInSession': {
				const record = target.record();
				if (!record) return false;
				const place = placeOf(record, found.holderId);
				const canMove = !record.leftOut.some((e) => e.id === found.holderId);
				this.#notice = { ...found, place, canMove };
				target.warn(`Already on ${place}`);
				return false;
			}
			case 'refused':
				this.#notice = { kind: 'refused', message: found.message };
				target.warn(found.message);
				return false;
		}
	}

	/** Another tile or card of the session holds the number. Once it is an item, Homebox says so. */
	#heldByOther(assetId: string): string | null {
		const record = this.target.record();
		const holder = record && numberHolder(record, assetId);
		if (!holder || holder === this.target.markedId() || isAdded(record, holder)) return null;
		return holder;
	}

	#answerFirst(): false {
		this.target.warn(ANSWER_FIRST);
		return false;
	}

	/** Move tag here: the blocked tag goes on the marked tile or card; the old holder changes on Submit all. */
	moveTagHere(): void {
		const notice = this.#notice;
		if (notice?.kind !== 'held') return;
		this.#notice = null;
		this.target.number(notice.assetId, notice.holder);
	}

	moveHere(): void {
		const notice = this.#notice;
		if (notice?.kind !== 'heldInSession' || !notice.canMove) return;
		this.#notice = null;
		this.target.moveHere(notice);
	}
}
