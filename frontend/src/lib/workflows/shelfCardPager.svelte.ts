/**
 * Which card's form is open on Review, and the way from one to the next (spec #192, #207).
 * Previous and Next follow the list order, passing over cards Submit all has added. Every way out
 * of a card (Next, Previous, Leave out, the list) first stores it (`finish`) and then stops what
 * still runs for it (`close`), so each card has its own `CardFormSession`. Submit all waits with an
 * open card (`shelfSubmit.keepOpen`), and the one it is writing doesn't open. The sheet
 * (`ShelfCardSheet`) draws this and owns the one history entry; while `session` is set, Review's
 * scans go to it.
 */
import type { ShelfCardRecord } from '$lib/services/shelfSessionStore';
import { cardFormFor, type CardFormSession } from './shelfCardForm.svelte';
import { shelfSession } from './shelfSession.svelte';
import { shelfSubmit } from './shelfSubmit.svelte';

export interface ShelfCardPagerDeps {
	/** Move a card to Left out, with its Undo toast. */
	leaveOut(cardId: string): void;
}

export class ShelfCardPager {
	#cardId = $state<string | null>(null);
	#session = $state.raw<CardFormSession | null>(null);
	#moving = false;
	/** Lets Submit all go on with the open card. */
	#release: (() => void) | null = null;
	/** The list was asked for while a card was still being stored. */
	#toList = false;

	constructor(private readonly deps: ShelfCardPagerDeps) {}

	/** The open card's form; null while the list shows. */
	get session(): CardFormSession | null {
		return this.#session;
	}

	get cardId(): string | null {
		return this.#cardId;
	}

	/** Where the open card stands on the list: "3 of 9". */
	get place(): { at: number; of: number } {
		const cards = this.#cards;
		return { at: cards.findIndex((c) => c.id === this.#cardId) + 1, of: cards.length };
	}

	get previousId(): string | null {
		return this.#neighbour(-1);
	}

	get nextId(): string | null {
		return this.#neighbour(1);
	}

	open(cardId: string): void {
		this.#toList = false;
		this.#show(cardId);
	}

	next(): Promise<void> {
		return this.#move(() => this.nextId);
	}

	previous(): Promise<void> {
		return this.#move(() => this.previousId);
	}

	/** Leave the open card out; the next card shows, or the list after the last one. */
	leaveOut(): Promise<void> {
		return this.#move(() => {
			const { cardId, nextId } = this;
			if (cardId) this.deps.leaveOut(cardId);
			return nextId;
		});
	}

	/** Done and Back: store the card and show the list. */
	toList(): Promise<void> {
		this.#toList = true;
		return this.#move(() => null);
	}

	/** The page went away with a form open. */
	dispose(): void {
		this.#show(null);
	}

	get #cards() {
		return shelfSession.record?.cards ?? [];
	}

	#neighbour(step: 1 | -1): string | null {
		const cards = this.#cards;
		const from = cards.findIndex((c) => c.id === this.#cardId);
		if (from < 0) return null;
		for (let i = from + step; cards[i]; i += step) if (this.#editable(cards[i])) return cards[i].id;
		return null;
	}

	#editable(card: ShelfCardRecord): boolean {
		return !card.submit?.item && !shelfSubmit.busy(card.id);
	}

	/** `leave` runs once the card is stored and says which card shows then. */
	async #move(leave: () => string | null): Promise<void> {
		const session = this.#session;
		if (!session || this.#moving) return;
		this.#moving = true;
		try {
			await session.finish();
			// The page may have gone meanwhile.
			if (this.#session !== session) return;
			session.close();
			const cardId = leave();
			this.#show(this.#toList ? null : cardId);
		} finally {
			this.#moving = false;
		}
	}

	#show(cardId: string | null): void {
		this.#session?.close();
		this.#release?.();
		const card = this.#cards.find((c) => c.id === cardId);
		const session = card && this.#editable(card) ? cardFormFor(card.id) : null;
		this.#release = session && card ? shelfSubmit.keepOpen(card.id) : null;
		this.#session = session;
		this.#cardId = session && card ? card.id : null;
		void session?.start();
	}
}
