/**
 * The photos on the Quick-add form (spec #42, ticket #110): the list the person is building, the
 * first one primary. After the item is created `uploadTo` sends them primary first; photos that
 * fail stay here, marked, until a retry uploads them or the form is discarded.
 */
import { imageFiles } from '$lib/utils/photoUpload';
import { revokeObjectUrl } from '$lib/utils/objectUrl';

export interface QuickAddPhoto {
	id: string;
	file: File;
	/** The last upload of this photo failed. */
	failed: boolean;
}

export class QuickAddPhotos {
	private _items = $state<QuickAddPhoto[]>([]);
	private nextId = 0;

	/** In order; the first is primary. */
	get items(): QuickAddPhoto[] {
		return this._items;
	}
	get primary(): QuickAddPhoto | undefined {
		return this._items[0];
	}

	/** Add the images among `files`; returns how many files were not images. */
	add(files: Iterable<File>): number {
		const { images, skipped } = imageFiles(files);
		this._items.push(...images.map((file) => ({ id: `p${this.nextId++}`, file, failed: false })));
		return skipped;
	}

	/** The photos as stored in the draft: the files themselves (IndexedDB keeps Blobs), in order. */
	snapshot(): File[] {
		return this._items.map((p) => p.file);
	}

	/** Replace the list with files from a draft (first is primary). */
	restore(files: Iterable<File>): void {
		this.clear();
		this.add(files);
	}

	makePrimary(id: string): void {
		const photo = this._items.find((p) => p.id === id);
		if (photo) this._items = [photo, ...this._items.filter((p) => p !== photo)];
	}

	remove(id: string): void {
		const photo = this._items.find((p) => p.id === id);
		if (photo) revokeObjectUrl(photo.file);
		this._items = this._items.filter((p) => p.id !== id);
	}

	clear(): void {
		this._items.forEach((p) => revokeObjectUrl(p.file));
		this._items = [];
	}

	/**
	 * Upload every photo still here, in order (primary first), one at a time. Uploaded photos
	 * leave the list; failed ones stay marked. Returns how many failed.
	 */
	async uploadTo(upload: (file: File) => Promise<unknown>): Promise<number> {
		for (const photo of [...this._items]) {
			try {
				await upload(photo.file);
				this.remove(photo.id);
			} catch {
				const current = this._items.find((p) => p.id === photo.id);
				if (current) current.failed = true;
			}
		}
		return this._items.length;
	}
}
