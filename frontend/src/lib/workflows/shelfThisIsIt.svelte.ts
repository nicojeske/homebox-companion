/**
 * Update this item on a shelf card (spec #46, #177): the card's answer to "Likely duplicate of an
 * existing item". `begin` reads the candidate and plans Quick-add's checklist over the card
 * (the card wording: "Move it here"); `apply` ("Apply on Submit all") leaves the card out as
 * "already have it · will update: ..." with the ticked lines stored on the entry. Nothing is
 * written here: Submit all does it (`shelfSubmit`'s update path).
 */
import { items } from '$lib/api/items';
import { leaveOut } from '$lib/shelf/leftOut';
import { planForCard, willText } from '$lib/shelf/thisIsIt';
import type { DuplicateCandidate } from '$lib/api/items';
import type { ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import { locationStore } from '$lib/stores/locations.svelte';
import { showToast } from '$lib/stores/ui.svelte';
import type { ItemDetail } from '$lib/types';
import { errorMessage } from '$lib/utils/errorMessage';
import { type LineKey, type ThisIsItLine } from './quickAddThisIsIt.svelte';
import { shelfSession } from './shelfSession.svelte';

export interface ShelfThisIsItDeps {
	getItem: (id: string, signal?: AbortSignal) => Promise<ItemDetail>;
	record: () => ShelfSessionRecord | null;
	update: (change: (record: ShelfSessionRecord) => void) => void;
	pathOf: (locationId: string) => string | null;
	error: (message: string) => void;
}

export class ShelfThisIsIt {
	cardId = $state<string | null>(null);
	target = $state<DuplicateCandidate | null>(null);
	lines = $state<ThisIsItLine[]>([]);
	loading = $state(false);

	readonly #deps: ShelfThisIsItDeps;
	#item: ItemDetail | null = null;

	constructor(deps?: Partial<ShelfThisIsItDeps>) {
		this.#deps = {
			getItem: (id, signal) => items.get(id, signal),
			record: () => shelfSession.record,
			update: (change) => shelfSession.update(change),
			pathOf: (id) => locationStore.pathOf(id) ?? null,
			error: (message) => showToast(message, 'error'),
			...deps,
		};
	}

	/** The checklist is showing. */
	get open(): boolean {
		return this.target !== null;
	}

	/** Update this item on `candidate`: reads the item and opens the checklist (also when nothing is offered). */
	async begin(cardId: string, candidate: DuplicateCandidate): Promise<boolean> {
		const record = this.#deps.record();
		const card = record?.cards.find((c) => c.id === cardId);
		if (!record?.location || !card || this.loading) return false;
		this.loading = true;
		try {
			const item = await this.#deps.getItem(candidate.id);
			this.#item = item;
			this.lines = planForCard(
				card,
				{ id: record.location, path: this.#deps.pathOf(record.location) ?? '' },
				item
			);
			this.cardId = cardId;
			this.target = candidate;
			return true;
		} catch (err) {
			this.#deps.error(errorMessage(err, `Could not open ${candidate.name}`));
			return false;
		} finally {
			this.loading = false;
		}
	}

	toggle(key: LineKey): void {
		const line = this.lines.find((l) => l.key === key);
		if (line) line.checked = !line.checked;
	}

	close(): void {
		this.cardId = null;
		this.target = null;
		this.lines = [];
		this.#item = null;
	}

	/** Apply on Submit all: the card goes to Left out with the ticked lines. Returns whether it did. */
	apply(): boolean {
		const { cardId, target } = this;
		if (!cardId || !target) return false;
		const plan = $state.snapshot(this.lines) as ThisIsItLine[];
		let done = false;
		this.#deps.update((r) => {
			done = leaveOut(r, cardId, {
				kind: 'have',
				itemId: target.id,
				itemName: this.#item?.name ?? target.name,
				will: willText(plan),
				plan,
			});
		});
		this.close();
		return done;
	}
}

export const shelfThisIsIt = new ShelfThisIsIt();
