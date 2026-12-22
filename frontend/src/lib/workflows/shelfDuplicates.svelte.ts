/**
 * The duplicate check of Review (spec #46, #178; #177 reads the same results for existing items).
 * `watch(cards)` is called with the included cards whenever they change: it runs the batch call
 * when the cards first appear and again when a name, serial or barcode changed, debounced (a
 * changed barcode runs at once: a scan is one deliberate act, not typing). A newer call aborts
 * the older one; a failed call keeps the last answer and sets `failed`: Review says so with a Retry.
 * `results[cardId]` holds that card's existing-item candidates (#177) and earlier-card matches (#178).
 */
import { items, type CardDuplicates, type DuplicateCardInput } from '$lib/api/items';
import { createLogger } from '$lib/utils/logger';

const log = createLogger({ prefix: 'ShelfDuplicates' });

export const DUPLICATE_DEBOUNCE_MS = 600;

export interface ShelfDuplicatesDeps {
	check?: (
		cards: DuplicateCardInput[],
		signal: AbortSignal
	) => Promise<{ cards: CardDuplicates[] }>;
	debounceMs?: number;
}

const key = (c: DuplicateCardInput) => `${c.id}\u0000${c.name}\u0000${c.serial}\u0000${c.barcode}`;
const barcodes = (cards: DuplicateCardInput[]) =>
	cards.map((c) => `${c.id}:${c.barcode}`).join('|');

export class ShelfDuplicates {
	results = $state<Record<string, CardDuplicates | undefined>>({});
	/** A call is out. */
	checking = $state(false);
	/** The last call failed: the answer on screen may be out of date. */
	failed = $state(false);

	readonly #check: NonNullable<ShelfDuplicatesDeps['check']>;
	readonly #debounceMs: number;
	#sent = '';
	#sentBarcodes = '';
	/** The cards of the latest call, for Retry. */
	#last: { cards: DuplicateCardInput[]; signature: string } | null = null;
	#timer: ReturnType<typeof setTimeout> | null = null;
	#abort: AbortController | null = null;

	constructor(deps: ShelfDuplicatesDeps = {}) {
		this.#check = deps.check ?? ((cards, signal) => items.likelyDuplicatesBatch(cards, signal));
		this.#debounceMs = deps.debounceMs ?? DUPLICATE_DEBOUNCE_MS;
	}

	watch(cards: DuplicateCardInput[]): void {
		const next = cards.map(key).join('\u0001');
		if (next === this.#sent) return;
		this.#clearTimer();
		if (cards.length === 0) {
			this.#abort?.abort();
			this.#sent = next;
			this.#sentBarcodes = '';
			this.results = {};
			this.checking = false;
			this.failed = false;
			return;
		}
		const now = this.#sent === '' || barcodes(cards) !== this.#sentBarcodes;
		const snapshot = cards.map((c) => ({ ...c }));
		if (now) void this.#run(snapshot, next);
		else this.#timer = setTimeout(() => void this.#run(snapshot, next), this.#debounceMs);
	}

	async #run(cards: DuplicateCardInput[], signature: string): Promise<void> {
		this.#timer = null;
		this.#abort?.abort();
		const abort = new AbortController();
		this.#abort = abort;
		this.#sent = signature;
		this.#sentBarcodes = barcodes(cards);
		this.#last = { cards, signature };
		this.checking = true;
		try {
			const answer = await this.#check(cards, abort.signal);
			if (abort.signal.aborted) return;
			this.results = Object.fromEntries(answer.cards.map((c) => [c.id, c]));
			this.failed = false;
		} catch (err) {
			if (abort.signal.aborted) return;
			log.warn('Duplicate check failed', err);
			this.failed = true;
			// Ask again on the next change rather than treating this answer as final.
			this.#sent = '';
		} finally {
			if (this.#abort === abort) this.checking = false;
		}
	}

	/** Ask again for the cards of the call that failed. */
	retry(): void {
		if (!this.#last) return;
		this.#clearTimer();
		void this.#run(this.#last.cards, this.#last.signature);
	}

	#clearTimer(): void {
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = null;
	}

	reset(): void {
		this.#clearTimer();
		this.#abort?.abort();
		this.#sent = '';
		this.#sentBarcodes = '';
		this.results = {};
		this.checking = false;
		this.failed = false;
		this.#last = null;
	}
}

export const shelfDuplicates = new ShelfDuplicates();
