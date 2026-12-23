/**
 * Quick-add's presets (spec #42, ticket #111): the ways into `/add` that arrive with something
 * already known (`?location=<id>`, `?barcode=<gtin>`, `?tag=001-312`). Each preset
 * registers here once and the workflow handles the rest: applying at once on an empty form, or
 * offering "Add to current draft" / "Start new" when a draft exists.
 *
 * To add a preset: write one `QuickAddPreset` and put it in `PRESETS`. `accepts` says whether
 * the value can be applied at all (so a stale link offers nothing); `apply` sets the form as a
 * scan would (always sets, with its source chip) and returns the toast's text naming the change.
 */
import { AUTOMATIC_ZONE_START, assetIdNumber, formatAssetId } from '$lib/utils/assetId';
import { parseScannedCode } from '$lib/utils/scanCode';
import type { QuickAddForm } from './quickAddForm.svelte';

/** What a preset may look up on the way in. */
export interface PresetContext {
	/** The full path of a location, `undefined` when it does not exist. */
	pathOf: (id: string) => string | undefined;
}

export interface QuickAddPreset {
	/** The query parameter that carries it. */
	param: string;
	accepts(value: string, ctx: PresetContext): boolean;
	/** Sets the form; returns the change as a sentence, "Location: Attic → Garage". */
	apply(form: QuickAddForm, value: string, ctx: PresetContext): string;
}

const locationPreset: QuickAddPreset = {
	param: 'location',
	accepts: (id, ctx) => ctx.pathOf(id) !== undefined,
	apply(form, id, ctx) {
		const path = ctx.pathOf(id) ?? '';
		const before = form.location;
		form.setLocation({ id, path }, 'locationPage');
		return before && before.id !== id ? `Location: ${before.path} → ${path}` : `Location: ${path}`;
	},
};

/** `?barcode=<gtin>` (Add as new item): sets Product barcode; the workflow then runs the lookup. */
const barcodePreset: QuickAddPreset = {
	param: 'barcode',
	accepts: (value) => parseScannedCode(value.trim()).kind === 'barcode',
	apply(form, value) {
		const code = parseScannedCode(value.trim());
		const gtin = code.kind === 'barcode' ? code.gtin : value;
		form.set('barcode', gtin, 'lookup');
		return `Product barcode: ${gtin}`;
	},
};

/**
 * `?tag=001-312` (New item with this tag on the spare asset tag page): sets Asset tag with the
 * Scan chip. That page already checked the tag is spare; the server checks again on save.
 */
const tagPreset: QuickAddPreset = {
	param: 'tag',
	accepts(value) {
		const n = assetIdNumber(value);
		return n > 0 && n < AUTOMATIC_ZONE_START;
	},
	apply(form, value) {
		const assetId = formatAssetId(assetIdNumber(value));
		const before = form.field('assetTag').value.trim();
		form.set('assetTag', assetId, 'scan');
		return before && before !== assetId
			? `Asset tag: ${before} → ${assetId}`
			: `Asset tag: ${assetId}`;
	},
};

export const PRESETS: readonly QuickAddPreset[] = [locationPreset, barcodePreset, tagPreset];

/** The preset waiting for the person's choice. */
export interface PendingPreset {
	param: string;
	value: string;
}

/** An applied preset: the toast's text and its Undo. */
export interface AppliedPreset {
	message: string;
	undo: () => void;
}
