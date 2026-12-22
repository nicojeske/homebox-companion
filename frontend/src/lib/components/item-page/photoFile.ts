import { items as itemsApi } from '$lib/api';
import type { ItemAttachmentRef } from '$lib/types';

/**
 * Crop & rotate on the item page (spec #183): fetching the photo, the editor open over the
 * viewer, or the edited copy being saved.
 */
export type CropStatus = 'idle' | 'loading' | 'editing' | 'saving';

/**
 * The photo's original file (not the viewer's downscaled rendition), named by its title, for
 * the Crop & rotate editor.
 */
export async function photoFile(itemId: string, photo: ItemAttachmentRef): Promise<File> {
	const { url, revoke } = await itemsApi.getThumbnail(itemId, photo.id);
	try {
		const blob = await (await fetch(url)).blob();
		return new File([blob], photo.title || 'photo.jpg', {
			type: blob.type || photo.mimeType || 'image/jpeg',
		});
	} finally {
		revoke();
	}
}
