import type { QuickAddAi, TellResult } from '$lib/workflows/quickAddAi.svelte';
import type { QuickAddAssetTag } from '$lib/workflows/quickAddAssetTag.svelte';
import type { QuickAddBarcode } from '$lib/workflows/quickAddBarcode.svelte';
import type { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import type { QuickAddPhotos } from '$lib/workflows/quickAddPhotos.svelte';
import type { QuickAddPrintTag } from '$lib/workflows/quickAddPrintTag.svelte';

/**
 * What the form's fields need from whoever hosts them (`QuickAddFields`): Quick-add itself and
 * the shelf scan's per-card session both satisfy it. `printTag` is null where the host has no
 * Print tag button on the Asset tag line.
 */
export interface FieldsSession {
	readonly form: QuickAddForm;
	readonly photos: QuickAddPhotos;
	readonly ai: Pick<
		QuickAddAi,
		'status' | 'statusText' | 'telling' | 'startedAt' | 'cancel' | 'canRetry' | 'retry'
	>;
	/** Tell the AI: `/correct` with the photos, the fields and the form's `aiNote`. */
	tellAi(): Promise<TellResult>;
	readonly barcode: QuickAddBarcode;
	readonly assetTag: QuickAddAssetTag;
	readonly printTag: QuickAddPrintTag | null;
	/** What writes the form, in the words the fields use: Quick-add 'save' (the default), a card 'Submit all'. */
	readonly writeWord?: string;
}
