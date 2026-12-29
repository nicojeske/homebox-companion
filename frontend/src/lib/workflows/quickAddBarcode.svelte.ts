/**
 * Quick-add's product barcode lookup (spec #42, ticket #114). A code arrives typed into Product
 * barcode (`commit`, on Enter or leaving the field) or from a preset or a scan (`run`). Then:
 *
 * 1. the exact match on `Barcode` (archived included); a match goes to the duplicate sheet at
 *    once and the lookup waits for "It's a different item" (`run(code, { skipMatch: true })`);
 * 2. the cached UPCitemdb lookup, whose answer `QuickAddForm.applyLookup` merges into the form.
 *
 * A failing match call is ignored and a failing lookup becomes an `error` answer: the barcode
 * stays on the form and everything stays typeable.
 */
import { barcode as barcodeApi, type BarcodeLookup, type BarcodeMatch } from '$lib/api/barcode';
import type { DuplicateCandidate } from '$lib/api/items';
import { parseScannedCode } from '$lib/utils/scanCode';
import type { QuickAddForm } from './quickAddForm.svelte';

/** A barcode match as a duplicate-sheet candidate. */
function candidateOf(match: BarcodeMatch): DuplicateCandidate {
	return {
		id: match.id,
		name: match.name,
		assetId: match.assetId,
		quantity: match.quantity ?? 1,
		thumbnailId: match.thumbnailId,
		path: match.path,
		state: match.state ?? { status: 'home', loan: null },
		reasons: ['barcode'],
	};
}

/** What a code turned out to be; null when the match or lookup was dropped (`cancel`, a newer code). */
export type BarcodeOutcome = { matches: DuplicateCandidate[] } | { answer: BarcodeLookup } | null;

export class QuickAddBarcode {
	private _loading = $state(false);
	private controller: AbortController | null = null;

	/** The typed text that was turned down, so the error goes away as soon as the text changes. */
	private _rejected = $state<string | null>(null);

	constructor(
		private readonly form: QuickAddForm,
		/** Existing items that carry the code: the duplicate sheet opens at once. */
		private readonly onMatches: (candidates: DuplicateCandidate[]) => void,
		/** Tell the person a different code replaced the old one; `undo` puts the form back. */
		private readonly notify?: (message: string, undo: () => void) => void
	) {}

	/** Why the typed Product barcode is no barcode; null while it is fine, empty or being edited. */
	get error(): string | null {
		const text = this.form.field('barcode').value.trim();
		if (this._rejected === null || text !== this._rejected) return null;
		return /^\d+$/.test(text) ? 'Check digit is wrong' : 'Not an EAN or UPC barcode';
	}

	/** Whether the field holds nothing or a valid barcode; otherwise shows the error (Save asks). */
	validate(): boolean {
		const text = this.form.field('barcode').value.trim();
		if (!text || parseScannedCode(text).kind === 'barcode') return true;
		this._rejected = text;
		return false;
	}

	/** A lookup is running (the card says so). */
	get loading(): boolean {
		return this._loading;
	}

	/**
	 * The Product barcode field was committed. A valid EAN/UPC is stored as GTIN and looked up
	 * unless it is the one already looked up; anything else does nothing.
	 */
	async commit(): Promise<void> {
		const typed = this.form.field('barcode').value.trim();
		if (!typed) return;
		if (!this.validate()) return;
		const code = parseScannedCode(typed);
		if (code.kind !== 'barcode') return;
		const known = this.form.lookup;
		if (known && known.code !== code.gtin) {
			// A different code over the looked up one: the same replacement rule as a scan.
			await this.replace(code.gtin, null, known.code);
			return;
		}
		if (this.form.field('barcode').value !== code.gtin) this.form.type('barcode', code.gtin);
		// An answer that can still change (error, limit) is asked again.
		if (known?.code === code.gtin && (known.status === 'hit' || known.status === 'miss')) return;
		await this.run(code.gtin);
	}

	/**
	 * A different product barcode replaces the one on the form (a scan, or typing over a looked up
	 * one): the values the old lookup filled and nobody touched go, the new code is set with
	 * `source` and looked up, and a toast names old to new with Undo.
	 */
	replace(
		gtin: string,
		source: 'scan' | null,
		old = this.form.field('barcode').value.trim()
	): Promise<BarcodeOutcome> {
		const snapshot = this.form.snapshot();
		// Typing already overwrote the field: Undo must bring the old code back.
		if (old) snapshot.fields.barcode = { value: old, source: null, pills: [] };
		this.form.dropLookupValues();
		this.form.set('barcode', gtin, source);
		const done = this.run(gtin);
		if (old && old !== gtin) {
			this.notify?.(`Product barcode: ${old} → ${gtin}`, () => {
				this.cancel();
				this.form.restore(snapshot);
			});
		}
		return done;
	}

	/** "Not this product": the barcode goes, with what its lookup filled and nobody edited since. */
	reject(): void {
		this.cancel();
		this.form.dropLookupValues();
		this.form.set('barcode', '', null);
		this._rejected = null;
	}

	/** Drop a running match or lookup: its answer is never applied (an Undo, a discarded form). */
	cancel(): void {
		this.controller?.abort();
		this.controller = null;
		this._loading = false;
	}

	/** Look the code up again: skip the server's cache once. */
	async again(): Promise<void> {
		const code = this.form.lookup?.code ?? this.form.field('barcode').value;
		await this.run(code, { skipMatch: true, refresh: true });
	}

	/** Match, then look up. `code` is a GTIN-13 or EAN-8 (as the parser gives it). */
	async run(
		code: string,
		{ skipMatch = false, refresh = false }: { skipMatch?: boolean; refresh?: boolean } = {}
	): Promise<BarcodeOutcome> {
		this.controller?.abort();
		const controller = (this.controller = new AbortController());
		const { signal } = controller;
		this._loading = true;
		try {
			if (!skipMatch) {
				const matches = await barcodeApi.items(code, signal).catch(() => null);
				if (signal.aborted) return null;
				if (matches && matches.items.length > 0) {
					const candidates = matches.items.map(candidateOf);
					this.onMatches(candidates);
					return { matches: candidates };
				}
			}
			let answer: BarcodeLookup;
			try {
				answer = await barcodeApi.lookup(code, { refresh, signal });
			} catch {
				if (signal.aborted) return null;
				answer = { code, status: 'error', product: null, cached: false, looked_up_at: null };
			}
			if (signal.aborted) return null;
			this.form.applyLookup(answer);
			return { answer };
		} finally {
			if (this.controller === controller) {
				this._loading = false;
				this.controller = null;
			}
		}
	}
}
