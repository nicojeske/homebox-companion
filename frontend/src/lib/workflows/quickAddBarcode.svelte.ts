/**
 * Quick-add's product barcode lookup (spec #42, ticket #114). A code arrives typed into Product
 * barcode (`commit`, on Enter or leaving the field) or from a preset or a scan (`run`). Then:
 *
 * 1. the exact match on `Barcode` (archived included); a match goes to the duplicate sheet at
 *    once and the lookup waits for "It's another one" (`run(code, { skipMatch: true })`);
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
		thumbnailId: match.thumbnailId,
		path: match.path,
		state: match.state ?? { status: 'home', loan: null },
		reasons: ['barcode'],
	};
}

export class QuickAddBarcode {
	private _loading = $state(false);
	private controller: AbortController | null = null;

	constructor(
		private readonly form: QuickAddForm,
		/** Existing items that carry the code: the duplicate sheet opens at once. */
		private readonly onMatches: (candidates: DuplicateCandidate[]) => void
	) {}

	/** A lookup is running (the card says so). */
	get loading(): boolean {
		return this._loading;
	}

	/**
	 * The Product barcode field was committed. A valid EAN/UPC is stored as GTIN and looked up
	 * unless it is the one already looked up; anything else does nothing.
	 */
	async commit(): Promise<void> {
		const code = parseScannedCode(this.form.field('barcode').value.trim());
		if (code.kind !== 'barcode') return;
		if (this.form.field('barcode').value !== code.gtin) this.form.type('barcode', code.gtin);
		const known = this.form.lookup;
		// An answer that can still change (error, limit) is asked again.
		if (known?.code === code.gtin && (known.status === 'hit' || known.status === 'miss')) return;
		await this.run(code.gtin);
	}

	/** Drop a running match or lookup: its answer is never applied (an Undo, a discarded form). */
	cancel(): void {
		this.controller?.abort();
		this.controller = null;
		this._loading = false;
	}

	/** Look the code up again: skip the server's cache once. */
	again(): Promise<void> {
		const code = this.form.lookup?.code ?? this.form.field('barcode').value;
		return this.run(code, { skipMatch: true, refresh: true });
	}

	/** Match, then look up. `code` is a GTIN-13 or EAN-8 (as the parser gives it). */
	async run(
		code: string,
		{ skipMatch = false, refresh = false }: { skipMatch?: boolean; refresh?: boolean } = {}
	): Promise<void> {
		this.controller?.abort();
		const controller = (this.controller = new AbortController());
		const { signal } = controller;
		this._loading = true;
		try {
			if (!skipMatch) {
				const matches = await barcodeApi.items(code, signal).catch(() => null);
				if (signal.aborted) return;
				if (matches && matches.items.length > 0) {
					this.onMatches(matches.items.map(candidateOf));
					return;
				}
			}
			let answer: BarcodeLookup;
			try {
				answer = await barcodeApi.lookup(code, { refresh, signal });
			} catch {
				if (signal.aborted) return;
				answer = { code, status: 'error', product: null, cached: false, looked_up_at: null };
			}
			if (signal.aborted) return;
			this.form.applyLookup(answer);
		} finally {
			if (this.controller === controller) {
				this._loading = false;
				this.controller = null;
			}
		}
	}
}
