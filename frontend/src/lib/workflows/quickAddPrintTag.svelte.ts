/**
 * Print tag beside the Asset tag field (spec #42, ticket #119). Reserves two numbers: the first
 * goes into the field (chip Printed), the second is a spare. Homebox only learns the number on
 * Save, so a discarded draft leaves a printed spare, which is harmless. A print that ends after
 * the next item started (`cancel`) leaves two spares and that item alone.
 */
import { formatAssetId } from '$lib/utils/assetId';
import { showToast, type ToastAction } from '$lib/stores/ui.svelte';
import type { QuickAddForm } from './quickAddForm.svelte';
import { TagPrintError, pairUp, type TagPair, type TagPrintOptions } from './tagPrint.svelte';

const SPARE = '· spare ';

export interface QuickAddPrintTagDeps {
	reserve(count: number): Promise<number[]>;
	print(
		pairs: Promise<TagPair[]>,
		options?: Pick<TagPrintOptions, 'retry'>
	): Promise<{ pairs: TagPair[] }>;
	reprintLastAction(): ToastAction;
	/** The printed number went in the field. */
	printed(): void;
	/** Toast the result with its Reprint last button. */
	notify(message: string, action: ToastAction): void;
}

export class QuickAddPrintTag {
	private _isPrinting = $state(false);
	/** Counts the items: a print knows the one it was for. */
	private itemRun = 0;

	constructor(
		private readonly form: QuickAddForm,
		private readonly deps: QuickAddPrintTagDeps
	) {}

	get isPrinting(): boolean {
		return this._isPrinting;
	}

	/** A new item: a print still running, or its later retry, is not for it. */
	cancel(): void {
		this.itemRun++;
	}

	/** Print tag shows only while the field holds no number. */
	get visible(): boolean {
		return this.form.field('assetTag').value.trim() === '';
	}

	/** Call straight from the click (the printer picker needs the gesture). True when printed. */
	async print(): Promise<boolean> {
		if (this._isPrinting || !this.visible) return false;
		this._isPrinting = true;
		const { itemRun } = this;
		try {
			const run = await this.deps.print(this.deps.reserve(2).then(pairUp), {
				retry: (same) => void this.finish(same[0], itemRun),
			});
			this.finish(run.pairs[0], itemRun);
			return true;
		} catch (error) {
			// The pipeline already toasted a TagPrintError (numbers and Reprint last).
			if (!(error instanceof TagPrintError)) showToast('Printing failed', 'error');
			return false;
		} finally {
			this._isPrinting = false;
		}
	}

	private finish([own, spare]: TagPair, itemRun: number): void {
		const assetId = formatAssetId(own);
		if (itemRun !== this.itemRun) {
			this.deps.notify(
				`Printed ${assetId} and ${formatAssetId(spare)} · both spare`,
				this.deps.reprintLastAction()
			);
			return;
		}
		if (this.visible) {
			this.form.set('assetTag', assetId, 'printed');
			this.deps.printed();
		}
		this.deps.notify(
			`Printed ${assetId} for this item ${SPARE}${formatAssetId(spare)}`,
			this.deps.reprintLastAction()
		);
	}
}
