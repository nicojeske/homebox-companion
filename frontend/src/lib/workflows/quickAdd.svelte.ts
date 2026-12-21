/**
 * The Quick-add screen's workflow (spec #42, ticket #109): opening with a location default,
 * the one-call save, the confirmation and Add another. The form's fields live in
 * `QuickAddForm`; pages call these methods and read the getters.
 *
 * Later tickets hang the draft (#111), photos (#110), duplicate check (#112), lookup, AI and
 * scans on `form` and extend `save()`.
 */
import { items, type ItemProblem } from '$lib/api/items';
import { locationStore } from '$lib/stores/locations.svelte';
import { errorMessage } from '$lib/utils/errorMessage';
import { defaultLocation, loadLastLocation, saveLastLocation } from '$lib/utils/quickAddLocation';
import { QuickAddForm } from './quickAddForm.svelte';
import { QuickAddPhotos } from './quickAddPhotos.svelte';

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
	/** The photos on the form; they upload after the item is created. */
	readonly photos = new QuickAddPhotos();
	private _phase = $state<'form' | 'saved'>('form');
	private _saving = $state(false);
	private _error = $state<string | null>(null);
	private _saved = $state<SavedItem | null>(null);
	private _photoTotal = $state(0);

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

	/** How many photos the saved item was given to upload, and how many still wait for a retry. */
	get photoSummary(): { total: number; failed: number } {
		return { total: this._photoTotal, failed: this.photos.items.length };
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

	/** One call creates the item (all or nothing), then the hints are read for the confirmation. */
	async save(signal?: AbortSignal): Promise<void> {
		const location = this.form.location;
		if (this._saving || !this.form.canSave || !location) return;
		this._saving = true;
		this._error = null;
		try {
			const result = await items.quickAdd(this.form.request(), signal);
			saveLastLocation(location.id);
			this._photoTotal = this.photos.items.length;
			await this.uploadPhotos(result.item.id, signal);
			const problems = await this.readProblems(result.item.id, signal);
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
		} finally {
			this._saving = false;
		}
	}

	/** Upload the photos still on the form to the saved item (primary first). */
	private uploadPhotos(itemId: string, signal?: AbortSignal): Promise<number> {
		return this.photos.uploadTo((file) => items.uploadAttachment(itemId, file, { signal }));
	}

	private readProblems(itemId: string, signal?: AbortSignal): Promise<ItemProblem[]> {
		return items
			.problems(itemId, signal)
			.then((r) => r.problems)
			.catch(() => []);
	}

	/** Confirmation's Retry: upload the photos that failed, then read the hints again. */
	async retryPhotos(signal?: AbortSignal): Promise<void> {
		const saved = this._saved;
		if (!saved || this._saving || this.photos.items.length === 0) return;
		this._saving = true;
		try {
			await this.uploadPhotos(saved.id, signal);
			this._saved = { ...saved, problems: await this.readProblems(saved.id, signal) };
		} finally {
			this._saving = false;
		}
	}

	/** A blank form with the same location (chip Last used). */
	addAnother(): void {
		this.form.reset({ keepLocation: true });
		this.photos.clear();
		this._photoTotal = 0;
		this._saved = null;
		this._error = null;
		this._phase = 'form';
	}
}

/** The one Quick-add on this screen. */
export const quickAdd = new QuickAdd();
