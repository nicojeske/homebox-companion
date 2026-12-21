/**
 * The Quick-add screen's workflow (spec #42, ticket #109): opening with a location default,
 * the one-call save, the confirmation and Add another. The form's fields live in
 * `QuickAddForm`; pages call these methods and read the getters.
 *
 * Later tickets hang the draft (#111), photos (#110), duplicate check (#112), lookup, AI and
 * scans on `form` and extend `save()`.
 */
import { items, type DuplicateCandidate, type ItemProblem } from '$lib/api/items';
import { locationStore } from '$lib/stores/locations.svelte';
import { errorMessage } from '$lib/utils/errorMessage';
import { defaultLocation, loadLastLocation, saveLastLocation } from '$lib/utils/quickAddLocation';
import { QuickAddForm } from './quickAddForm.svelte';

/** The confirmation card's content. */
export interface SavedItem {
	id: string;
	name: string;
	/** The location's full path. */
	path: string;
	assetId: string | null;
	problems: ItemProblem[];
}

export class QuickAdd {
	readonly form = new QuickAddForm();
	private _phase = $state<'form' | 'saved'>('form');
	private _saving = $state(false);
	private _error = $state<string | null>(null);
	private _saved = $state<SavedItem | null>(null);
	private _duplicates = $state<DuplicateCandidate[]>([]);

	get phase(): 'form' | 'saved' {
		return this._phase;
	}
	get saving(): boolean {
		return this._saving;
	}
	/** The save bar's error, until the next try. */
	get error(): string | null {
		return this._error;
	}
	get saved(): SavedItem | null {
		return this._saved;
	}

	/** The likely duplicates the duplicate sheet shows; empty when the sheet is closed. */
	get duplicates(): DuplicateCandidate[] {
		return this._duplicates;
	}

	/**
	 * Fill the location default: `?location=` (From location page), else the last location used
	 * on this device (Last used), else nothing. A location the form already holds stays.
	 * Call once the location tree is loaded.
	 */
	open(params: { location: string | null }): void {
		if (this.form.location) return;
		const found = defaultLocation({
			fromQuery: params.location,
			remembered: loadLastLocation(),
			pathOf: (id) => locationStore.pathOf(id),
		});
		if (found) this.form.setLocation(found, found.source);
	}

	/**
	 * Save: first ask for likely duplicates (name, serial, barcode); any found open the duplicate
	 * sheet (`duplicates`) and nothing is written. A failing check never blocks the save.
	 */
	async save(signal?: AbortSignal): Promise<void> {
		if (this._saving || !this.form.canSave || !this.form.location) return;
		this._saving = true;
		this._error = null;
		try {
			const found = await this.findDuplicates(signal);
			if (found.length > 0) {
				this._duplicates = found;
				return;
			}
			await this.write(signal);
		} finally {
			this._saving = false;
		}
	}

	/** "It's another one": close the sheet and carry on saving without asking again. */
	async saveAnother(signal?: AbortSignal): Promise<void> {
		if (this._saving || !this.form.canSave || !this.form.location) return;
		this._duplicates = [];
		this._saving = true;
		this._error = null;
		try {
			await this.write(signal);
		} finally {
			this._saving = false;
		}
	}

	/** Close the duplicate sheet and keep the draft as it is. */
	dismissDuplicates(): void {
		this._duplicates = [];
	}

	/** Just open: drop the draft (the view confirms first and navigates). */
	discardDraft(): void {
		this._duplicates = [];
		this._error = null;
		this.form.reset();
	}

	private async findDuplicates(signal?: AbortSignal): Promise<DuplicateCandidate[]> {
		const text = (name: 'name' | 'serial' | 'barcode') => this.form.field(name).value.trim();
		const draft = { name: text('name'), serial: text('serial'), barcode: text('barcode') };
		try {
			return (await items.likelyDuplicates(draft, signal)).candidates;
		} catch {
			return [];
		}
	}

	/** One call creates the item (all or nothing), then the hints are read for the confirmation. */
	private async write(signal?: AbortSignal): Promise<void> {
		const location = this.form.location;
		if (!location) return;
		try {
			const result = await items.quickAdd(this.form.request(), signal);
			saveLastLocation(location.id);
			const problems = await items
				.problems(result.item.id, signal)
				.then((r) => r.problems)
				.catch(() => []);
			this._saved = {
				id: result.item.id,
				name: result.item.name,
				path: location.path,
				assetId: result.item.assetId ?? null,
				problems,
			};
			this._phase = 'saved';
		} catch (err) {
			this._error = errorMessage(err, 'Could not save the item');
		}
	}

	/** A blank form with the same location (chip Last used). */
	addAnother(): void {
		this.form.reset({ keepLocation: true });
		this._saved = null;
		this._error = null;
		this._duplicates = [];
		this._phase = 'form';
	}
}

/** The one Quick-add on this screen. */
export const quickAdd = new QuickAdd();
