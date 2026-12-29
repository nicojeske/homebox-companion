/**
 * What both shelf steps do with a scanned code, once (spec #46): Capture's tiles and Review's
 * cards differ only in what a location, a number or a barcode lands on. This classifies the code
 * (`shelfCode.ts`), keeps the block the last scan left (a tag held by an item, by any other tile or
 * card of the session, or refused) with its Move buttons, and hands everything else to the step's
 * `target`.
 *
 * A block is said once: in the notice, and on the open camera's card (a tag an item holds with
 * Open there); no toast. The notice belongs
 * to the tile or card it was scanned for (`targetId`) and shows only while that one is still the
 * marked one, on the same step of the same session.
 */
import type { HolderRef } from '$lib/api/entities';
import { cameraResult } from '$lib/scan/camera/cameraResult.svelte';
import { openHolderAction } from '$lib/scan/openHolder';
import type { TaskOutcome } from '$lib/scan/router.svelte';
import { classifyShelfCode, type ShelfCodeLookups } from '$lib/scan/shelfCode';
import { ANSWER_FIRST } from '$lib/scan/task';
import type { ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import type { ScannedCode } from '$lib/utils/scanCode';
import { isAdded, numberHolder, placeOf } from './numbers';

export type ShelfScanNotice = ShelfScanBlock & {
	/** The tile or card the scan was for; null when there was none. */
	targetId: string | null;
};

export type ShelfScanBlock =
	| { kind: 'held'; assetId: string; holder: HolderRef }
	/** `place`: "tile 4", "card 4". No Move here for a tag an "already have it" entry gives its item. */
	| {
			kind: 'heldInSession';
			assetId: string;
			holderId: string;
			place: string;
			canMove: boolean;
	  }
	| { kind: 'refused'; assetId: string; message: string };

/** What a step puts a scanned code on: its tiles or its cards. */
export interface ShelfScanTarget {
	lookups: Omit<ShelfCodeLookups, 'heldInSession'>;
	record(): ShelfSessionRecord | null;
	/** The marked tile or card. */
	markedId(): string | null;
	/** A second one that may hold a number without being "another" (Review: just tagged). */
	alsoOwn?(): string | null;
	location(locationId: string): TaskOutcome | Promise<TaskOutcome>;
	barcode(gtin: string): TaskOutcome;
	/** The number goes on the marked tile or card; `from` is the item it moves from (Move tag here). */
	number(assetId: string, from: HolderRef | null): TaskOutcome;
	/** Move here: the number leaves the other tile or card and goes on the marked one. */
	moveHere(notice: Extract<ShelfScanNotice, { kind: 'heldInSession' }>): void;
	warn(message: string): void;
	/** A block the notice says: the open camera's card says it too. */
	blocked(message: string): void;
	/** Why the marked tile or card takes no such tag by scan, null when it does. */
	tagRefusal?(assetId: string): string | null;
	/** A sheet asks about one of the things a scan would change: scans are refused until it is answered. */
	asking?(): boolean;
}

export class ShelfScanDispatch {
	#held = $state.raw<{
		notice: ShelfScanNotice;
		record: ShelfSessionRecord | null;
		step: string | undefined;
	} | null>(null);

	constructor(private readonly target: ShelfScanTarget) {}

	/** Why the last tag did not go on: the block (with its buttons) or the refusal. */
	get notice(): ShelfScanNotice | null {
		const held = this.#held;
		if (!held) return null;
		const record = this.target.record();
		const current =
			record === held.record &&
			record?.step === held.step &&
			this.target.markedId() === held.notice.targetId;
		return current ? held.notice : null;
	}

	clearNotice(): void {
		this.#held = null;
	}

	async onCode(code: ScannedCode): Promise<TaskOutcome> {
		const { target } = this;
		if (target.asking?.()) return this.#answerFirst();
		// As they are now: an answer that comes late belongs to the session and step it was asked in.
		const record = target.record();
		const at = { record, step: record?.step };
		const found = await classifyShelfCode(code, {
			...target.lookups,
			heldInSession: (assetId) => this.#heldByOther(assetId),
		});
		// It may have opened while Homebox was asked.
		if (target.asking?.()) return this.#answerFirst();
		if ('notForTask' in found) return found;
		if (found.kind === 'location') return target.location(found.locationId);
		if (found.kind === 'barcode') return target.barcode(found.gtin);

		this.#held = null;
		const refusal = target.tagRefusal?.(found.assetId);
		if (refusal) {
			target.warn(refusal);
			return false;
		}
		switch (found.kind) {
			case 'spare':
				return target.number(found.assetId, null);
			case 'held':
				return this.#block(
					at,
					{ kind: 'held', assetId: found.assetId, holder: found.holder },
					`Already on ${found.holder.name}`
				);
			case 'heldInSession': {
				const now = target.record();
				if (!now) return false;
				const place = placeOf(now, found.holderId);
				const canMove = !now.leftOut.some((e) => e.id === found.holderId);
				return this.#block(at, { ...found, place, canMove }, `Already on ${place}`);
			}
			case 'refused':
				return this.#block(at, found, found.message);
		}
	}

	#block(
		at: { record: ShelfSessionRecord | null; step: string | undefined },
		block: ShelfScanBlock,
		message: string
	): false {
		this.#held = { notice: { ...block, targetId: this.target.markedId() }, ...at };
		this.target.blocked(message);
		// The same words again, with the way to the item: it takes the card's place.
		if (block.kind === 'held') {
			const action = openHolderAction(block.holder);
			cameraResult.show({ tone: 'fail', text: message, action });
		}
		return false;
	}

	/** Another tile or card of the session holds the number. Once it is an item, Homebox says so. */
	#heldByOther(assetId: string): string | null {
		const record = this.target.record();
		const holder = record && numberHolder(record, assetId);
		if (!holder || holder === this.target.markedId() || holder === this.target.alsoOwn?.())
			return null;
		if (isAdded(record, holder)) return null;
		return holder;
	}

	#answerFirst(): false {
		this.target.warn(ANSWER_FIRST);
		return false;
	}

	/** Move tag here: the blocked tag goes on the marked tile or card; the old holder changes on Submit all. */
	moveTagHere(): void {
		const notice = this.notice;
		if (notice?.kind !== 'held') return;
		this.#held = null;
		this.target.number(notice.assetId, notice.holder);
	}

	moveHere(): void {
		const notice = this.notice;
		if (notice?.kind !== 'heldInSession' || !notice.canMove) return;
		this.#held = null;
		this.target.moveHere(notice);
	}
}
