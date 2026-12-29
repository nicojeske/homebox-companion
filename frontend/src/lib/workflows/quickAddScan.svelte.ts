/**
 * What Quick-add does with a scanned code while `/add` is open on a touch device (spec #42,
 * ticket #117). `/add` registers as a scan task (see `QuickAdd.startScanning`); its
 * `QuickAddScanTask` gets the codes from the router, one at a time, and calls this.
 *
 * - **Location code**: sets Location (chip Scan).
 * - **Product barcode**: sets Product barcode (chip Scan) and runs the match and lookup.
 * - **Rescans replace**: a second location or barcode replaces the earlier one with a toast
 *   "old → new" and Undo. A barcode rescan takes back only what the previous lookup filled and
 *   you did not touch (`QuickAddForm.dropLookupValues`).
 *
 * - **Asset tag** (#118): goes to `QuickAddAssetTag` (spare / held / refused rules).
 *
 * Each says on the camera's card what it did (`show`), a barcode once its lookup answered.
 *
 * `classify` reads a code without changing anything, `apply` puts it on the form: in between
 * `QuickAddScanTask` decides who gets it, and a shelf card's form that it is still open.
 */
import type { CodeKind, TaskOutcome } from '$lib/scan/router.svelte';
import { droppedLookup, lookupResult, ownedResult } from '$lib/scan/barcodeResult';
import type { ScanResult, ScanResultCard } from '$lib/scan/camera/cameraResult.svelte';
import { locationFromCode, type LocationLookups } from '$lib/scan/locationTask';
import { openHolderAction } from '$lib/scan/openHolder';
import type { ScannedCode } from '$lib/utils/scanCode';
import type { AssetTagNotice, QuickAddAssetTag } from './quickAddAssetTag.svelte';
import type { BarcodeOutcome, QuickAddBarcode } from './quickAddBarcode.svelte';
import type { QuickAddForm } from './quickAddForm.svelte';

/** The code kinds the task takes. `entity` is here so an item label gets a worded refusal. */
export const QUICK_ADD_HANDLES: readonly CodeKind[] = ['location', 'entity', 'barcode', 'asset'];

/** A code the form can use. */
export type UsableCode =
	| { kind: 'location'; id: string; path: string }
	| { kind: 'barcode'; gtin: string }
	| { kind: 'spare'; assetId: string };

/** What a scanned code is to the form: usable, a tag it cannot take, or no code for it at all. */
export type FormCode =
	| UsableCode
	| { kind: 'blocked'; assetId: string; notice: AssetTagNotice }
	| { notForTask: string | null };

export interface QuickAddScanDeps {
	/** Takes asset tags (spare, held, refused). */
	assetTag: QuickAddAssetTag;
	lookups: LocationLookups;
	/** The full path of a location, `undefined` when Homebox has no such location. */
	pathOf(id: string): string | undefined;
	/** Tell the person what a scan replaced; `undo` puts the form back as it was. */
	notify(message: string, undo?: () => void): void;
	/** The open camera's card: what the scan did. */
	show: ScanResultCard['show'];
	/** A scanned spare tag went on the form. */
	tagSet?(assetId: string): void;
}

function barcodeResult(gtin: string, found: BarcodeOutcome): ScanResult {
	if (!found) return droppedLookup(gtin);
	if ('answer' in found) return lookupResult(found.answer);
	return ownedResult(found.matches[0].name);
}

export class QuickAddScan {
	constructor(
		private readonly form: QuickAddForm,
		private readonly barcode: QuickAddBarcode,
		private readonly deps: QuickAddScanDeps
	) {}

	/** What a code is to the form. Asks Homebox, changes nothing. */
	async classify(code: ScannedCode): Promise<FormCode> {
		if (code.kind === 'barcode') return { kind: 'barcode', gtin: code.gtin };
		if (code.kind === 'asset') {
			// A tag held by a location names that location, like a location code (Scanning
			// everywhere's rule); held by an item or spare, it is the Asset tag field's.
			const found = await locationFromCode(code, this.deps.lookups).catch(() => null);
			if (found && 'locationId' in found) return this.locationCode(found.locationId);
			const { assetId } = code;
			const notice = await this.deps.assetTag.check(assetId);
			return notice ? { kind: 'blocked', assetId, notice } : { kind: 'spare', assetId };
		}
		const found = await locationFromCode(code, this.deps.lookups);
		return 'notForTask' in found ? found : this.locationCode(found.locationId);
	}

	/** Put a code on the form, or show why a tag cannot go on it. */
	apply(code: FormCode): TaskOutcome {
		if ('notForTask' in code) return code;
		switch (code.kind) {
			case 'location':
				return this.setLocation(code);
			case 'barcode':
				return this.product(code.gtin);
			case 'spare': {
				this.deps.show({ tone: 'ok', text: `Tag ${code.assetId} set` });
				const taken = this.deps.assetTag.take(code.assetId, null);
				if (taken) this.deps.tagSet?.(code.assetId);
				return taken;
			}
			case 'blocked': {
				const { assetId, notice } = code;
				this.deps.show({
					tone: 'fail',
					text:
						notice.kind === 'held'
							? `Tag ${assetId} is already on ${notice.holder.name}`
							: notice.message,
					action: notice.kind === 'held' ? openHolderAction(notice.holder) : undefined,
				});
				return this.deps.assetTag.take(assetId, notice);
			}
		}
	}

	private locationCode(id: string): FormCode {
		const path = this.deps.pathOf(id);
		return path === undefined
			? { notForTask: 'That is not a location in Homebox' }
			: { kind: 'location', id, path };
	}

	private setLocation({ id, path }: { id: string; path: string }): TaskOutcome {
		const before = this.form.location;
		this.deps.show({ tone: 'ok', text: `Location: ${path}` });
		if (before?.id === id && before.source === 'scan') return true;
		const snapshot = this.form.snapshot();
		this.form.setLocation({ id, path }, 'scan');
		if (before && before.id !== id) {
			this.deps.notify(`Location: ${before.path} → ${path}`, () => this.undo(snapshot));
		}
		return true;
	}

	private product(gtin: string): TaskOutcome {
		if (this.form.field('barcode').value.trim() === gtin) {
			const known = this.form.lookup;
			this.deps.show(
				known?.code === gtin
					? lookupResult(known)
					: { tone: 'info', text: `Barcode ${gtin} is already set` }
			);
			return true;
		}
		const update = this.deps.show({ tone: 'wait', text: `Looking up ${gtin}…` });
		void this.barcode.replace(gtin, 'scan').then((found) => update?.(barcodeResult(gtin, found)));
		return true;
	}

	/** Undo: the form as it was, and a lookup still running for the replaced scan is dropped. */
	private undo(snapshot: ReturnType<QuickAddForm['snapshot']>): void {
		this.barcode.cancel();
		this.form.restore(snapshot);
	}
}
