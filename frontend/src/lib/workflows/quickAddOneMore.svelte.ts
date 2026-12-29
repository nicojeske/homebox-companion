/**
 * "One more of these" (spec #192, #200): the duplicate sheet's answer when the scanned product
 * barcode is on an item already owned. One write adds 1 to its quantity (toast with Undo; the
 * location and state stay) and the form is ready for the next item. The draft is dropped, so
 * with a photo or an asset tag on it the question `confirming` comes first.
 */
import { items, type DuplicateCandidate, type StateChangeResult } from '$lib/api/items';
import { changeItemState } from '$lib/services/itemStateChange';
import { showToast } from '$lib/stores/ui.svelte';
import { errorMessage } from '$lib/utils/errorMessage';

/** A barcode match that is still owned. */
export function offersOneMore(candidate: DuplicateCandidate): boolean {
	return candidate.reasons.includes('barcode') && candidate.state.status !== 'gone';
}

/** After the Undo: "Back to 1 of Drill" (the name as the server worded it). */
function backTo({ message, undo }: StateChangeResult, name: string): string {
	const before = undo.before?.entity?.quantity;
	const named = /^Now \S+ of (.*)$/.exec(message)?.[1] ?? name;
	return before === undefined ? `Undone: ${message}` : `Back to ${before} of ${named}`;
}

export interface QuickAddOneMoreDeps {
	/** The draft holds something that would be lost: a photo or an asset tag. */
	drops(): boolean;
	/** Counts the items: it changes when a new one starts. */
	itemRun(): number;
	/** The item was added to: start the next one. */
	added(): void;
}

export class QuickAddOneMore {
	private _busy = $state(false);
	private _confirming = $state<DuplicateCandidate | null>(null);

	constructor(private readonly deps: QuickAddOneMoreDeps) {}

	/** The draft would lose something, so "Update this item" is the main button. */
	get drops(): boolean {
		return this.deps.drops();
	}
	/** The write is under way. */
	get busy(): boolean {
		return this._busy;
	}
	/** The item the "drop the draft?" question is about. */
	get confirming(): DuplicateCandidate | null {
		return this._confirming;
	}

	/** The button: add at once, or ask first when the draft holds more. */
	async choose(candidate: DuplicateCandidate): Promise<void> {
		if (this.drops) this._confirming = candidate;
		else await this.add(candidate);
	}

	async confirm(): Promise<void> {
		const candidate = this._confirming;
		this._confirming = null;
		if (candidate) await this.add(candidate);
	}

	/** The question goes; a write already sent stays. */
	cancel(): void {
		this._confirming = null;
	}

	private async add(candidate: DuplicateCandidate): Promise<void> {
		if (this._busy) return;
		this._busy = true;
		const itemRun = this.deps.itemRun();
		try {
			await changeItemState(
				candidate.id,
				(id) => items.addQuantity(id, 1),
				() => {},
				(result) => backTo(result, candidate.name)
			);
			if (itemRun === this.deps.itemRun()) this.deps.added();
		} catch (err) {
			showToast(errorMessage(err, `Could not add one to ${candidate.name}`), 'error');
		} finally {
			this._busy = false;
		}
	}
}
