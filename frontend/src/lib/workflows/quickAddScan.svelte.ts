/**
 * What Quick-add does with a scanned code while `/add` is open on a touch device (spec #42,
 * ticket #117). `/add` registers as a scan task (see `QuickAdd.startScanning`); the router
 * hands each code it handles to `onCode`, one at a time.
 *
 * - **Location code**: sets Location (chip Scan).
 * - **Product barcode**: sets Product barcode (chip Scan) and runs the match and lookup.
 * - **Rescans replace**: a second location or barcode replaces the earlier one with a toast
 *   "old → new" and Undo. A barcode rescan takes back only what the previous lookup filled and
 *   you did not touch (`QuickAddForm.dropLookupValues`).
 *
 * - **Asset tag** (#118): goes to `QuickAddAssetTag.enter` (spare / held / refused rules).
 */
import type { CodeKind, TaskOutcome } from '$lib/scan/router.svelte';
import { locationFromCode, type LocationLookups } from '$lib/scan/locationTask';
import type { ScannedCode } from '$lib/utils/scanCode';
import type { QuickAddAssetTag } from './quickAddAssetTag.svelte';
import type { QuickAddBarcode } from './quickAddBarcode.svelte';
import type { QuickAddForm } from './quickAddForm.svelte';

/** The code kinds the task takes. `entity` is here so an item label gets a worded refusal. */
export const QUICK_ADD_HANDLES: readonly CodeKind[] = ['location', 'entity', 'barcode', 'asset'];

export interface QuickAddScanDeps {
	/** Takes asset tags (spare, held, refused). */
	assetTag: QuickAddAssetTag;
	lookups: LocationLookups;
	/** The full path of a location, `undefined` when Homebox has no such location. */
	pathOf(id: string): string | undefined;
	/** Tell the person what a scan replaced; `undo` puts the form back as it was. */
	notify(message: string, undo?: () => void): void;
}

export class QuickAddScan {
	constructor(
		private readonly form: QuickAddForm,
		private readonly barcode: QuickAddBarcode,
		private readonly deps: QuickAddScanDeps
	) {}

	async onCode(code: ScannedCode): Promise<TaskOutcome> {
		switch (code.kind) {
			case 'location':
			case 'entity':
				return this.location(code);
			case 'barcode':
				return this.product(code.gtin);
			case 'asset': {
				// A tag held by a location names that location, like a location code (Scanning
				// everywhere's rule); held by an item or spare, it is the Asset tag field's.
				const found = await locationFromCode(code, this.deps.lookups).catch(() => null);
				if (found && 'locationId' in found) return this.setLocation(found.locationId);
				return this.deps.assetTag.enter(code.assetId);
			}
			default:
				return { notForTask: null };
		}
	}

	private async location(code: ScannedCode): Promise<TaskOutcome> {
		const found = await locationFromCode(code, this.deps.lookups);
		if ('notForTask' in found) return found;
		return this.setLocation(found.locationId);
	}

	private setLocation(locationId: string): TaskOutcome {
		const found = { locationId };
		const path = this.deps.pathOf(found.locationId);
		if (path === undefined) return { notForTask: 'That is not a location in Homebox' };
		const before = this.form.location;
		if (before?.id === found.locationId && before.source === 'scan') return true;
		const snapshot = this.form.snapshot();
		this.form.setLocation({ id: found.locationId, path }, 'scan');
		if (before) this.deps.notify(`Location: ${before.path} → ${path}`, () => this.undo(snapshot));
		return true;
	}

	private product(gtin: string): TaskOutcome {
		if (this.form.field('barcode').value.trim() === gtin) return true;
		void this.barcode.replace(gtin, 'scan');
		return true;
	}

	/** Undo: the form as it was, and a lookup still running for the replaced scan is dropped. */
	private undo(snapshot: ReturnType<QuickAddForm['snapshot']>): void {
		this.barcode.cancel();
		this.form.restore(snapshot);
	}
}
