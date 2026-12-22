/**
 * What Review does with a scanned code while no card form is open (spec #46, ticket #175), as
 * the task table says. The target is the marked card ("Next scan goes here", `cardMark.ts`):
 *
 * - **Location code**: sets the card's location (toast with Undo).
 * - **Spare asset tag**: sets the card's number and moves the mark to the next untagged card.
 * - **Tag held by an item**: blocked (`notice`: Open that item, Move tag here; the old holder
 *   changes on Submit all). **Held by another card**: "Already on card 4 · Move here".
 * - **Refused tags**: Scanning everywhere's words.
 * - **Product barcode**: stored in the card's Barcode field (the duplicate check sees it at once)
 *   and the cached lookup fills the card's empty fields by Quick-add's merge rule.
 * - **Rescans replace** with a toast naming old to new and Undo.
 *
 * While a card's form is open its own `QuickAddScan` takes the codes instead. `shelfCode.ts`
 * decides what a code is; this applies it to the session record.
 */
import type { HolderRef } from '$lib/api/entities';
import type { BarcodeLookup } from '$lib/api/barcode';
import type { TaskOutcome } from '$lib/scan/router.svelte';
import { classifyShelfCode, type ShelfCodeLookups } from '$lib/scan/shelfCode';
import type { ShelfCardRecord, ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import type { ScannedCode } from '$lib/utils/scanCode';
import { advanceMark, markedCardId } from './cardMark';

export type ReviewNotice =
	| { kind: 'held'; assetId: string; holder: HolderRef }
	| { kind: 'heldInSession'; assetId: string; holderId: string; position: number }
	| { kind: 'refused'; message: string };

export interface ReviewScanDeps {
	lookups: Omit<ShelfCodeLookups, 'heldInSession'>;
	record(): ShelfSessionRecord | null;
	update(change: (record: ShelfSessionRecord) => void): void;
	/** The full path of a location, undefined when Homebox has no such location. */
	pathOf(id: string): string | undefined;
	/** The cached product lookup for a GTIN. */
	lookup(gtin: string): Promise<BarcodeLookup>;
	notify(message: string, undo?: () => void): void;
	warn(message: string): void;
}

type Saved = { cardId: string; form: ShelfCardRecord['form']; mark: string | null };

export class ReviewScan {
	#notice = $state<ReviewNotice | null>(null);
	/** The newest lookup per card: an older answer, or one for a replaced code, is dropped. */
	#runs: Record<string, number> = {};

	constructor(private readonly deps: ReviewScanDeps) {}

	get notice(): ReviewNotice | null {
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
				this.deps.warn(`Already on card ${position}`);
				return false;
			}
			case 'refused':
				this.#notice = { kind: 'refused', message: found.message };
				this.deps.warn(found.message);
				return false;
		}
	}

	/** Move tag here: the blocked tag goes on the marked card; the old holder changes on Submit all. */
	moveTagHere(): void {
		const notice = this.#notice;
		if (notice?.kind !== 'held') return;
		this.#notice = null;
		this.#number(notice.assetId, notice.holder);
	}

	/** Move here: the tag leaves the other card and goes on the marked one. */
	moveHere(): void {
		const notice = this.#notice;
		if (notice?.kind !== 'heldInSession') return;
		this.#notice = null;
		const marked = this.#markedId();
		if (!marked) return;
		const saved = [this.#save(marked), this.#save(notice.holderId)];
		const from = this.#position(notice.holderId);
		let moveFrom: HolderRef | null = null;
		this.#edit(notice.holderId, (form) => {
			moveFrom = form.moveFrom;
			form.set('assetTag', '', null);
		});
		this.#edit(marked, (form) => {
			form.set('assetTag', notice.assetId, 'scan');
			form.setMoveFrom(moveFrom);
		});
		this.deps.update((r) => advanceMark(r, marked));
		this.deps.notify(
			`${notice.assetId} moved from card ${from} to card ${this.#position(marked)}`,
			() => this.#restore(saved)
		);
	}

	#cards(): ShelfCardRecord[] {
		return this.deps.record()?.cards ?? [];
	}

	#markedId(): string | null {
		const record = this.deps.record();
		return record ? markedCardId(record) : null;
	}

	#position(cardId: string): number {
		return this.#cards().findIndex((c) => c.id === cardId) + 1;
	}

	#heldByOther(assetId: string): string | null {
		const marked = this.#markedId();
		return (
			this.#cards().find((c) => c.form.fields.assetTag.value.trim() === assetId && c.id !== marked)
				?.id ?? null
		);
	}

	/** The card's form and the mark as they are now, for Undo. */
	#save(cardId: string): Saved {
		const card = this.#cards().find((c) => c.id === cardId);
		return {
			cardId,
			form: structuredClone($state.snapshot(card?.form)) as ShelfCardRecord['form'],
			mark: this.deps.record()?.marks.card ?? null,
		};
	}

	#restore(saved: Saved[]): void {
		for (const { cardId } of saved) this.#runs[cardId] = (this.#runs[cardId] ?? 0) + 1;
		this.deps.update((r) => {
			for (const { cardId, form } of saved) {
				const card = r.cards.find((c) => c.id === cardId);
				if (card) card.form = structuredClone(form);
			}
			r.marks.card = saved[0]?.mark ?? null;
		});
	}

	/** Change a card's form through Quick-add's form rules, and store it back. */
	#edit(cardId: string, change: (form: QuickAddForm) => void): void {
		this.deps.update((r) => {
			const card = r.cards.find((c) => c.id === cardId);
			if (!card) return;
			const form = new QuickAddForm();
			form.restore($state.snapshot(card.form));
			change(form);
			card.form = form.snapshot();
		});
	}

	/** The marked card, or a toast and a failed scan when there is none. */
	#needMarked(): string | null {
		const marked = this.#markedId();
		if (!marked) this.deps.warn('Nothing to scan onto: the list has no cards');
		return marked;
	}

	#location(locationId: string): TaskOutcome {
		const path = this.deps.pathOf(locationId);
		if (path === undefined) return { notForTask: 'That is not a location in Homebox' };
		const id = this.#needMarked();
		if (!id) return false;
		const before = this.#cards().find((c) => c.id === id)?.form.location;
		if (before?.id === locationId) return true;
		const saved = [this.#save(id)];
		this.#edit(id, (form) => form.setLocation({ id: locationId, path }, 'scan'));
		this.deps.notify(`Card ${this.#position(id)} location: ${before?.path ?? '-'} → ${path}`, () =>
			this.#restore(saved)
		);
		return true;
	}

	#number(assetId: string, from: HolderRef | null = null): TaskOutcome {
		const id = this.#needMarked();
		if (!id) return false;
		const before = this.#cards()
			.find((c) => c.id === id)
			?.form.fields.assetTag.value.trim();
		// A marked card that already has a tag means every card has one: no silent replace.
		if (before) {
			this.deps.warn('All cards have a tag: open a card to change its tag');
			return false;
		}
		this.#edit(id, (form) => {
			form.set('assetTag', assetId, 'scan');
			form.setMoveFrom(from);
		});
		this.deps.update((r) => advanceMark(r, id));
		return true;
	}

	#barcode(gtin: string): TaskOutcome {
		const id = this.#needMarked();
		if (!id) return false;
		const before = this.#cards()
			.find((c) => c.id === id)
			?.form.fields.barcode?.value.trim();
		if (before === gtin) return true;
		const saved = [this.#save(id)];
		// Stored now, so the duplicate check sees it at once; the lookup fills in behind.
		this.#edit(id, (form) => {
			form.dropLookupValues();
			form.set('barcode', gtin, 'scan');
		});
		const run = (this.#runs[id] ?? 0) + 1;
		this.#runs[id] = run;
		void this.#fill(id, gtin, run);
		if (before) {
			this.deps.notify(`Card ${this.#position(id)} product barcode: ${before} → ${gtin}`, () =>
				this.#restore(saved)
			);
		}
		return true;
	}

	/** The cached lookup's answer fills the card's empty fields (Quick-add's merge rule). */
	async #fill(cardId: string, gtin: string, run: number): Promise<void> {
		let answer: BarcodeLookup;
		try {
			answer = await this.deps.lookup(gtin);
		} catch {
			answer = { code: gtin, status: 'error', product: null, cached: false, looked_up_at: null };
		}
		if (this.#runs[cardId] !== run) return;
		const card = this.#cards().find((c) => c.id === cardId);
		if (!card || card.form.fields.barcode?.value.trim() !== gtin) return;
		this.#edit(cardId, (form) => form.applyLookup(answer));
	}
}
