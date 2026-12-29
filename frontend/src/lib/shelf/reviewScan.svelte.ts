/**
 * What Review does with a scanned code while no card form is open (spec #46, ticket #175), as
 * the task table says. The target is the marked card ("Next scan goes here", `cardMark.ts`):
 *
 * - **Location code**: sets the card's location (toast with Undo).
 * - **Spare asset tag**: sets the card's number (toast with Undo, camera or not). The mark stays,
 *   so a barcode or location right after goes to the same card; the next tag moves on to the next
 *   untagged card (#213). A card chosen by hand that has a tag keeps it (change it in the form).
 * - **Tag held by an item**: blocked (`notice`: Open that item, Move tag here; the old holder
 *   changes on Submit all). **Held by another card, or a tile that waits on Review**: "Already
 *   on card 4 · Move here".
 * - **Refused tags**: Scanning everywhere's words.
 * - **Product barcode**: stored in the card's Barcode field (the duplicate check sees it at once)
 *   and the cached lookup fills the card's empty fields by Quick-add's merge rule.
 * - **Rescans replace** with a toast naming old to new and Undo.
 * - **A card Submit all is writing** takes no scan: the item would be made without it.
 * - **While a duplicate sheet or checklist is open** every scan is refused ("Answer this first").
 *
 * Each says what it did on the open camera's card (`show`), a barcode once its lookup answered; a
 * refusal goes through `warn`.
 *
 * While a card's form is open its own `QuickAddScan` takes the codes instead. `shelfCode.ts`
 * decides what a code is; this applies it to the session record.
 */
import type { HolderRef } from '$lib/api/entities';
import type { BarcodeLookup } from '$lib/api/barcode';
import { droppedLookup, lookupResult, ownedResult } from '$lib/scan/barcodeResult';
import type { ScanResult, ScanResultCard } from '$lib/scan/camera/cameraResult.svelte';
import type { TaskOutcome } from '$lib/scan/router.svelte';
import type { ShelfCodeLookups } from '$lib/scan/shelfCode';
import type { ShelfCardRecord, ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import type { ScannedCode } from '$lib/utils/scanCode';
import { cardNumber, markCard, markedCardId, tagCardId, tagLanded } from './cardMark';
import { clearNumber, isAdded, placeOf, rememberNumber } from './numbers';
import { ShelfScanDispatch, type ShelfScanNotice } from './scanDispatch.svelte';

export type ReviewNotice = ShelfScanNotice;

export interface ReviewScanDeps {
	lookups: Omit<ShelfCodeLookups, 'heldInSession'>;
	record(): ShelfSessionRecord | null;
	update(change: (record: ShelfSessionRecord) => void): void;
	/** The full path of a location, undefined when Homebox has no such location. */
	pathOf(id: string): string | undefined;
	/** The cached product lookup for a GTIN. */
	lookup(gtin: string): Promise<BarcodeLookup>;
	/** The name of an item in Homebox that has the barcode, null when none has. */
	owned(gtin: string): Promise<string | null>;
	notify(message: string, undo?: () => void): void;
	/** A refusal or block: on the camera's card or as a toast. */
	warn(message: string): void;
	/** The open camera's card: what the scan did. Null when no camera shows it. */
	show: ScanResultCard['show'];
	/** The duplicate sheet or Update this item's checklist waits for an answer. */
	asking(): boolean;
	/** Submit all is writing this card now. */
	busy(cardId: string): boolean;
}

type Saved = {
	cardId: string;
	form: ShelfCardRecord['form'];
	mark: string | null;
	tagged: string | null;
};

export class ReviewScan {
	readonly #dispatch: ShelfScanDispatch;
	/** The newest lookup per card: an older answer, or one for a replaced code, is dropped. */
	#runs: Record<string, number> = {};

	constructor(private readonly deps: ReviewScanDeps) {
		this.#dispatch = new ShelfScanDispatch({
			lookups: deps.lookups,
			record: () => deps.record(),
			markedId: () => this.#tagId(),
			alsoOwn: () => this.#markedId(),
			location: (id) => this.#location(id),
			barcode: (gtin) => this.#barcode(gtin),
			number: (assetId, from) => this.#number(assetId, from),
			moveHere: (notice) => this.#moveHere(notice),
			warn: (message) => deps.warn(message),
			blocked: (message) => void deps.show({ tone: 'fail', text: message }),
			asking: () => deps.asking(),
		});
	}

	get notice(): ReviewNotice | null {
		return this.#dispatch.notice;
	}

	clearNotice(): void {
		this.#dispatch.clearNotice();
	}

	onCode(code: ScannedCode): Promise<TaskOutcome> {
		return this.#dispatch.onCode(code);
	}

	/** Move tag here: the blocked tag goes on the marked card; the old holder changes on Submit all. */
	moveTagHere(): void {
		this.#dispatch.moveTagHere();
	}

	/** Move here: the tag leaves the other card or tile and goes on the marked card. */
	moveHere(): void {
		this.#dispatch.moveHere();
	}

	#moveHere(notice: Extract<ReviewNotice, { kind: 'heldInSession' }>): void {
		const record = this.deps.record();
		const marked = this.#needMarked(this.#tagId());
		if (!record || !marked || this.#keepsTag(marked) || this.#isBusy(notice.holderId)) return;
		const saved = this.#save(marked);
		const giveBack = rememberNumber(record, notice.holderId);
		const from = placeOf(record, notice.holderId);
		let moveFrom: HolderRef | null = null;
		this.deps.update((r) => {
			moveFrom = clearNumber(r, notice.holderId) ?? null;
		});
		this.#edit(marked, (form) => {
			form.set('assetTag', notice.assetId, 'scan');
			form.setMoveFrom(moveFrom);
		});
		this.deps.update((r) => tagLanded(r, marked));
		this.deps.notify(
			`${notice.assetId} moved from ${from} to card ${this.#position(marked)}`,
			() => {
				if (this.#untag(saved, notice.assetId)) this.deps.update(giveBack);
			}
		);
	}

	#cards(): ShelfCardRecord[] {
		return this.deps.record()?.cards ?? [];
	}

	#markedId(): string | null {
		const record = this.deps.record();
		return record ? markedCardId(record) : null;
	}

	/** Where the next spare tag goes: past the card that just got one. */
	#tagId(): string | null {
		const record = this.deps.record();
		return record ? tagCardId(record) : null;
	}

	#position(cardId: string): number {
		return this.#cards().findIndex((c) => c.id === cardId) + 1;
	}

	/** The card's form and the mark as they are now, for Undo. */
	#save(cardId: string): Saved {
		const card = this.#cards().find((c) => c.id === cardId);
		return {
			cardId,
			form: structuredClone($state.snapshot(card?.form)) as ShelfCardRecord['form'],
			mark: this.deps.record()?.marks.card ?? null,
			tagged: this.deps.record()?.marks.tagged ?? null,
		};
	}

	#restore({ cardId, form, mark }: Saved): void {
		if (this.#isFixed(cardId)) return;
		this.#runs[cardId] = (this.#runs[cardId] ?? 0) + 1;
		this.deps.update((r) => {
			const card = r.cards.find((c) => c.id === cardId);
			if (card) card.form = structuredClone(form);
			r.marks.card = mark;
		});
	}

	/**
	 * A tag's Undo: only the tag goes (a barcode or edit made since stays) and the card is marked
	 * again. False when the card can't change any more.
	 */
	#untag({ cardId, form: before, tagged }: Saved, assetId: string): boolean {
		if (this.#isFixed(cardId)) return false;
		this.#edit(cardId, (form) => {
			if (form.field('assetTag').value.trim() !== assetId) return;
			const was = before.fields.assetTag;
			form.set('assetTag', was?.value ?? '', was?.source ?? null);
			form.setMoveFrom(before.moveFrom ?? null);
		});
		this.deps.update((r) => {
			r.marks.tagged = tagged;
			markCard(r, cardId);
		});
		return true;
	}

	/** The card is added or being added: true, with a toast. */
	#isFixed(cardId: string): boolean {
		if (this.#isBusy(cardId)) return true;
		const record = this.deps.record();
		if (!record || !isAdded(record, cardId)) return false;
		this.deps.warn(`Card ${this.#position(cardId)} is added: change it on the item`);
		return true;
	}

	/** Submit all is writing the card: true, with a toast. */
	#isBusy(cardId: string): boolean {
		if (!this.deps.busy(cardId)) return false;
		this.deps.warn(`Card ${this.#position(cardId)} is being added`);
		return true;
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

	/** A scan never replaces a card's tag: true, with a toast, when the card has one. */
	#keepsTag(cardId: string): boolean {
		const card = this.#cards().find((c) => c.id === cardId);
		if (!card || !cardNumber(card)) return false;
		this.deps.warn(`Card ${this.#position(cardId)} already has a tag: open the card to change it`);
		return true;
	}

	/** The marked card, or a toast and a failed scan when there is none. */
	#needMarked(marked = this.#markedId()): string | null {
		if (!marked) {
			const why = this.#cards().length ? 'every card is added' : 'the list has no cards';
			this.deps.warn(`Nothing to scan onto: ${why}`);
		}
		return marked && !this.#isBusy(marked) ? marked : null;
	}

	#location(locationId: string): TaskOutcome {
		const path = this.deps.pathOf(locationId);
		if (path === undefined) return { notForTask: 'That is not a location in Homebox' };
		const id = this.#needMarked();
		if (!id) return false;
		const before = this.#cards().find((c) => c.id === id)?.form.location;
		this.deps.show({ tone: 'ok', text: `Location of card ${this.#position(id)}: ${path}` });
		if (before?.id === locationId) return true;
		const saved = this.#save(id);
		this.#edit(id, (form) => form.setLocation({ id: locationId, path }, 'scan'));
		this.deps.notify(`Card ${this.#position(id)} location: ${before?.path ?? '-'} → ${path}`, () =>
			this.#restore(saved)
		);
		return true;
	}

	#number(assetId: string, from: HolderRef | null = null): TaskOutcome {
		const said = (cardId: string): ScanResult => ({
			tone: 'ok',
			text: `Tag ${assetId} set on card ${this.#position(cardId)}`,
		});
		// The marked card's own tag read again (a double read): a quiet yes.
		const marked = this.#markedId();
		const own = this.#cards().find((c) => c.id === marked);
		if (own && cardNumber(own) === assetId) {
			if (this.#isBusy(own.id)) return false;
			this.deps.show(said(own.id));
			return true;
		}
		const id = this.#needMarked(this.#tagId());
		if (!id || this.#keepsTag(id)) return false;
		const saved = this.#save(id);
		this.#edit(id, (form) => {
			form.set('assetTag', assetId, 'scan');
			form.setMoveFrom(from);
		});
		this.deps.update((r) => tagLanded(r, id));
		this.deps.show(said(id));
		this.deps.notify(said(id).text, () => void this.#untag(saved, assetId));
		return true;
	}

	#barcode(gtin: string): TaskOutcome {
		const id = this.#needMarked();
		if (!id) return false;
		const before = this.#cards()
			.find((c) => c.id === id)
			?.form.fields.barcode?.value.trim();
		if (before === gtin) {
			this.deps.show({ tone: 'ok', text: `Barcode ${gtin} set on card ${this.#position(id)}` });
			return true;
		}
		const saved = this.#save(id);
		// Stored now, so the duplicate check sees it at once; the lookup fills in behind.
		this.#edit(id, (form) => {
			form.dropLookupValues();
			form.set('barcode', gtin, 'scan');
		});
		const run = (this.#runs[id] ?? 0) + 1;
		this.#runs[id] = run;
		const update = this.deps.show({ tone: 'wait', text: `Looking up ${gtin}…` });
		void this.#fill(id, gtin, run).then((result) => update?.(result));
		// The first one is confirmed too, unless the camera's card just did: nothing was replaced.
		if (before || !update) {
			const change = before ? `${before} → ${gtin}` : gtin;
			this.deps.notify(`Card ${this.#position(id)} product barcode: ${change}`, () =>
				this.#restore(saved)
			);
		}
		return true;
	}

	/**
	 * The cached lookup's answer fills the card's empty fields (Quick-add's merge rule). Resolves
	 * with what the camera says about it: an item already owned comes first (the row then says
	 * Likely duplicate).
	 */
	async #fill(cardId: string, gtin: string, run: number): Promise<ScanResult> {
		const [answer, owned] = await Promise.all([
			this.deps.lookup(gtin).catch((): BarcodeLookup => {
				return { code: gtin, status: 'error', product: null, cached: false, looked_up_at: null };
			}),
			this.deps.owned(gtin).catch(() => null),
		]);
		if (this.#runs[cardId] !== run) return droppedLookup(gtin);
		const card = this.#cards().find((c) => c.id === cardId);
		if (!card || card.form.fields.barcode?.value.trim() !== gtin) return droppedLookup(gtin);
		this.#edit(cardId, (form) => form.applyLookup(answer));
		return owned ? ownedResult(owned) : lookupResult(answer);
	}
}
