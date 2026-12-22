/**
 * Add photos to an existing item, one after another, through the server's upload. Used by the
 * item page (and Cleanup's photo fixes) and by Quick-add's Saved card. The screens re-read once
 * something went up.
 */
import { items } from '$lib/api/items';
import { createLogger } from '$lib/utils/logger';
import { imageFiles, uploadErrorMessage } from '$lib/utils/photoUpload';
import { refreshAfterItemWrite } from './itemStateChange';

const log = createLogger({ prefix: 'AddItemPhotos' });

export interface AddItemPhotosOptions {
	/** The first photo becomes the primary one (the item has none yet). */
	primaryFirst?: boolean;
	/** Runs after each photo that went up, before the next one. */
	added?: (file: File) => unknown;
}

/**
 * Files that are not images are left out; the first failure stops. Returns why something could
 * not be added, or null when every image went up.
 */
export async function addItemPhotos(
	itemId: string,
	files: Iterable<File>,
	{ primaryFirst = false, added }: AddItemPhotosOptions = {}
): Promise<string | null> {
	const { images } = imageFiles(files);
	if (images.length === 0) return 'Only photos can be added.';
	let count = 0;
	try {
		for (const image of images) {
			if (primaryFirst && count === 0) {
				await items.uploadAttachment(itemId, image, { primary: true });
			} else {
				await items.uploadAttachment(itemId, image);
			}
			count++;
			await added?.(image);
		}
		return null;
	} catch (error) {
		log.error('Failed to upload a photo', error);
		return uploadErrorMessage(error);
	} finally {
		if (count > 0) refreshAfterItemWrite();
	}
}
