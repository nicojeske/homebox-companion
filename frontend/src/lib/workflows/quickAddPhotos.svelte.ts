/**
 * The photos on the Quick-add form (spec #42, ticket #110): the list the person is building, the
 * first one primary. After the item is created `uploadTo` sends them primary first; photos that
 * fail stay here, marked, until a retry uploads them or the form is discarded. Each photo also
 * remembers whether the AI has read it (`read`, kept in the draft).
 */
import { notify } from '$lib/services/undoableToast';
import { dismissToast } from '$lib/stores/ui.svelte';
import { imageFiles } from '$lib/utils/photoUpload';
import { revokeObjectUrl } from '$lib/utils/objectUrl';

export interface QuickAddPhoto {
	id: string;
	file: File;
	/** The last upload of this photo failed. */
	failed: boolean;
	/** The AI's answer took this photo into account. */
	read: boolean;
}

export class QuickAddPhotos {
	private _items = $state<QuickAddPhoto[]>([]);
	private nextId = 0;
	/** The draft's primary photo has not gone up yet (it failed, or nothing was uploaded). */
	private _primaryPending = true;
	private _small = $state(false);
	/** Bumped when the removed photos can no longer come back, and their Undo toasts. */
	private undoEpoch = 0;
	private undoToasts: number[] = [];

	/** In order; the first is primary. */
	get items(): QuickAddPhoto[] {
		return this._items;
	}
	get primary(): QuickAddPhoto | undefined {
		return this._items[0];
	}
	/**
	 * The chosen primary photo is still to upload. While it is, uploads ask Homebox for primary on
	 * the first photo, so a retry puts it first even after a later photo got in ahead of it.
	 */
	get primaryPending(): boolean {
		return this._primaryPending;
	}

	/**
	 * The phone's big photo has shrunk into its thumbnail, so the fields the AI filled are in view.
	 * `QuickAddAi` shrinks it when it has read new photos; a tap on a thumbnail makes it big again.
	 */
	get small(): boolean {
		return this._small && this._items.length > 0;
	}
	shrink(): void {
		this._small = true;
	}
	enlarge(): void {
		this._small = false;
	}

	/** Add the images among `files`; returns how many files were not images. */
	add(files: Iterable<File>): number {
		const { images, skipped } = imageFiles(files);
		this._items.push(
			...images.map((file) => ({ id: `p${this.nextId++}`, file, failed: false, read: false }))
		);
		return skipped;
	}

	/** The photos as stored in the draft: the files themselves (IndexedDB keeps Blobs), in order. */
	snapshot(): File[] {
		return this._items.map((p) => p.file);
	}

	/** Which of them the AI has read, in the same order. */
	readSnapshot(): boolean[] {
		return this._items.map((p) => p.read);
	}

	/** The AI read these photos (false: what it read was taken back). */
	markRead(ids: readonly string[], read = true): void {
		for (const photo of this._items) if (ids.includes(photo.id)) photo.read = read;
	}

	/**
	 * Replace the list with files from a draft (first is primary). Without `read` they count as
	 * read: an older draft, or a shelf card read from them.
	 */
	restore(
		files: Iterable<File>,
		options: { primaryPending?: boolean; read?: readonly boolean[] } = {}
	): void {
		this.clear();
		this.add(files);
		this._items.forEach((p, i) => (p.read = options.read?.[i] ?? true));
		this._primaryPending = options.primaryPending ?? true;
	}

	makePrimary(id: string): void {
		const photo = this._items.find((p) => p.id === id);
		if (photo) this._items = [photo, ...this._items.filter((p) => p !== photo)];
	}

	/** Swap a photo's file for another in the same place (a crop, or the whole photo again); returns the new id. */
	replace(id: string, file: File): string | null {
		const at = this._items.findIndex((p) => p.id === id);
		if (at < 0) return null;
		revokeObjectUrl(this._items[at].file);
		const photo = { id: `p${this.nextId++}`, file, failed: false, read: false };
		this._items[at] = photo;
		return photo.id;
	}

	remove(id: string): void {
		const photo = this._items.find((p) => p.id === id);
		if (photo) revokeObjectUrl(photo.file);
		this._items = this._items.filter((p) => p.id !== id);
		if (this._items.length === 0) this._small = false;
	}

	/** The × on a photo: it goes, and the toast's Undo puts it back where it was, as it was. */
	removeUndoably(id: string): void {
		const at = this._items.findIndex((p) => p.id === id);
		if (at < 0) return;
		const photo = this._items[at];
		const epoch = this.undoEpoch;
		this.remove(id);
		this.undoToasts.push(
			notify('Photo removed', () => {
				if (epoch !== this.undoEpoch || this._items.some((p) => p.id === id)) return;
				this._items.splice(at, 0, photo);
			})
		);
	}

	/** The form moved on (saved, another item, a closed card): no removed photo comes back. */
	dropUndo(): void {
		this.undoEpoch++;
		for (const toast of this.undoToasts.splice(0)) dismissToast(toast);
	}

	clear(): void {
		this.dropUndo();
		this._items.forEach((p) => revokeObjectUrl(p.file));
		this._items = [];
		this._primaryPending = true;
		this._small = false;
	}

	/**
	 * Upload every photo still here, in order (primary first), one at a time. Uploaded photos
	 * leave the list; failed ones stay marked. The chosen primary photo is sent with
	 * `primary: true` while it is pending (`claimPrimary: false` for an item that has its own
	 * primary, which stays). Returns how many failed. A photo that left the list meanwhile (the
	 * next item started) still goes up, but changes nothing here.
	 */
	async uploadTo(
		upload: (file: File, options: { primary: boolean }) => Promise<unknown>,
		{ claimPrimary = true }: { claimPrimary?: boolean } = {}
	): Promise<number> {
		this.dropUndo();
		const first = this._items[0];
		const listed = (id: string) => this._items.find((p) => p.id === id);
		let failed = 0;
		for (const photo of [...this._items]) {
			const primary = claimPrimary && this._primaryPending && photo === first;
			try {
				await upload(photo.file, { primary });
				if (primary && listed(photo.id)) this._primaryPending = false;
				this.remove(photo.id);
			} catch {
				failed++;
				const current = listed(photo.id);
				if (current) current.failed = true;
			}
		}
		return failed;
	}
}
