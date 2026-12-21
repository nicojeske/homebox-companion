/**
 * Adding photos to an item (spec #40, the item card's photo strip): which files a pick, drop or
 * paste adds, and what an upload failure says on the strip. Rendering lives in ItemPhotos.svelte;
 * uploads go through `itemDetailWorkflow.addPhotos`.
 */
import { ApiError } from '$lib/api/client';

/** Phone photos some browsers hand over without a MIME type (HEIC on desktop Chrome, say). */
const IMAGE_EXTENSION = /\.(jpe?g|png|webp|gif|heic|heif|avif)$/i;

const TRY_AGAIN = 'Could not add the photo. Try again.';

function isImage(file: File): boolean {
	return file.type ? file.type.startsWith('image/') : IMAGE_EXTENSION.test(file.name);
}

/** The images among `files` (in order), and how many files were something else. */
export function imageFiles(files: Iterable<File>): { images: File[]; skipped: number } {
	const all = Array.from(files);
	const images = all.filter(isImage);
	return { images, skipped: all.length - images.length };
}

/**
 * The image files on a clipboard (Ctrl+V of a screenshot or a copied image). Empty when it holds
 * none, so a paste of text goes on as usual.
 */
export function clipboardImages(data: Pick<DataTransfer, 'items'> | null): File[] {
	if (!data) return [];
	const files: File[] = [];
	for (const entry of Array.from(data.items)) {
		if (entry.kind !== 'file') continue;
		const pasted = entry.getAsFile();
		if (pasted && isImage(pasted)) files.push(pasted);
	}
	return files;
}

/**
 * What the strip says when an upload failed: the server's reason when it refused the photo (too
 * large, empty), else to try again.
 */
export function uploadErrorMessage(error: unknown): string {
	const refused =
		error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 401;
	return refused && error.message ? error.message : TRY_AGAIN;
}
