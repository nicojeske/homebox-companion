import type { EditState } from '$lib/photos/cropRotate';
import type { QuickAddAi, TellResult } from '$lib/workflows/quickAddAi.svelte';
import type { QuickAddAssetTag } from '$lib/workflows/quickAddAssetTag.svelte';
import type { QuickAddBarcode } from '$lib/workflows/quickAddBarcode.svelte';
import type { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import type { QuickAddPhoto, QuickAddPhotos } from '$lib/workflows/quickAddPhotos.svelte';
import type { QuickAddPrintTag } from '$lib/workflows/quickAddPrintTag.svelte';

/**
 * Crop & rotate that remembers (a several-things card's shelf photo): the editor works on the
 * whole photo and starts from the last crop, and the whole photo can come back.
 */
export interface PhotoCrops {
	/** What the editor opens for this photo; null when it can't be read. */
	source(photo: QuickAddPhoto): Promise<{ file: File; edit: EditState | null } | null>;
	/** The edited copy takes the photo's place; returns the new photo's id. */
	save(photo: QuickAddPhoto, file: File, edit: EditState): string | null;
	/** The photo is a remembered crop: Use whole photo shows. */
	isCrop(photo: QuickAddPhoto): boolean;
	/** Use whole photo; returns the new photo's id, null when it can't be read. */
	useWhole(photo: QuickAddPhoto): Promise<string | null>;
}

/**
 * What the form's fields need from whoever hosts them (`QuickAddFields`): Quick-add itself and
 * the shelf scan's per-card session both satisfy it. `printTag` is null where the host has no
 * Print tag button on the Asset tag line.
 */
export interface FieldsSession {
	readonly form: QuickAddForm;
	readonly photos: QuickAddPhotos;
	/** Set where crops are remembered; without it Crop & rotate only swaps the photo. */
	readonly crops?: PhotoCrops | null;
	readonly ai: Pick<
		QuickAddAi,
		| 'status'
		| 'statusText'
		| 'telling'
		| 'startedAt'
		| 'cancel'
		| 'canRetry'
		| 'retry'
		| 'unread'
		| 'readPhotos'
		| 'dropLookupRead'
	>;
	/** Tell the AI: `/correct` with the photos, the fields and the form's `aiNote`. */
	tellAi(): Promise<TellResult>;
	readonly barcode: QuickAddBarcode;
	readonly assetTag: QuickAddAssetTag;
	readonly printTag: QuickAddPrintTag | null;
	/** What writes the form, in the words the fields use: Quick-add 'save' (the default), a card 'Submit all'. */
	readonly writeWord?: string;
}
