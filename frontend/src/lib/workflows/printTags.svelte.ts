/**
 * PrintTagsService - the Print spare tags screen (`/print-tags`).
 *
 * Choose a row count (one row is two tags), see the range, print the batch: all its numbers are
 * reserved at once, then each row prints as one job with progress. On a failure the batch stops
 * at the failed row: Resume prints the rest with the same numbers, Stop here leaves them as
 * gaps. Reprint last prints the last print again with the same progress. Printing itself goes
 * through the shared pipeline (`tagPrint`); this only keeps the screen's state.
 */

import { showToast } from '$lib/stores/ui.svelte';
import { AUTOMATIC_ZONE_START, formatAssetId } from '$lib/utils/assetId';
import { printerDevice, type PrinterDeviceService } from './printerDevice.svelte';
import { printerSettings, type PrinterSettingsService } from './printerSettings.svelte';
import {
	TagPrintError,
	describeTags,
	pairUp,
	tagPrint,
	type TagPair,
	type TagPrintService,
} from './tagPrint.svelte';

export const MIN_ROWS = 1;
export const MAX_ROWS = 50;
export const DEFAULT_ROWS = 10;

export type RowStatus = 'waiting' | 'printing' | 'printed' | 'failed' | 'skipped';

export interface BatchRow {
	pair: TagPair;
	status: RowStatus;
}

export interface Batch {
	/** New numbers reserved for this batch, or the last print again. */
	kind: 'new' | 'reprint';
	/** The batch's numbers, one pair per row; null while they are being reserved. */
	pairs: TagPair[] | null;
	/** Rows printed so far; rows print in order, so this is also the next row's index. */
	printed: number;
	phase: 'printing' | 'failed' | 'done' | 'stopped';
	/** Why the batch stopped, when it failed. */
	error: string | null;
}

function reason(error: unknown): string {
	return error instanceof Error && error.message ? error.message : 'Printing failed';
}

export class PrintTagsService {
	rowCount = $state(DEFAULT_ROWS);
	/** The batch printing or last printed on this screen; null before the first. */
	batch = $state<Batch | null>(null);

	readonly #tagPrint: Pick<TagPrintService, 'print' | 'lastPrint'>;
	readonly #settings: Pick<PrinterSettingsService, 'state' | 'printDisabledReason' | 'reserve'>;
	readonly #device: Pick<PrinterDeviceService, 'busy'>;

	constructor(
		tagPrint: Pick<TagPrintService, 'print' | 'lastPrint'>,
		settings: Pick<PrinterSettingsService, 'state' | 'printDisabledReason' | 'reserve'>,
		device: Pick<PrinterDeviceService, 'busy'>
	) {
		this.#tagPrint = tagPrint;
		this.#settings = settings;
		this.#device = device;
	}

	/** Set the row count, kept to whole rows from 1 to 50. */
	setRowCount(value: number): void {
		if (Number.isNaN(value)) return;
		this.rowCount = Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.trunc(value)));
	}

	get tagCount(): number {
		return this.rowCount * 2;
	}

	/** The numbers the next batch takes ("001-281 to 001-300"); null until the number is set. */
	get range(): string | null {
		const next = this.#settings.state?.next_tag_number ?? null;
		if (next === null) return null;
		return `${formatAssetId(next)} to ${formatAssetId(next + this.tagCount - 1)}`;
	}

	/** Why Print is disabled; null when the batch can print. */
	get disabledReason(): string | null {
		const reason = this.#settings.printDisabledReason;
		if (reason) return reason;
		const next = this.#settings.state?.next_tag_number ?? null;
		if (next !== null && next + this.tagCount > AUTOMATIC_ZONE_START) {
			const left = AUTOMATIC_ZONE_START - next;
			return `Only ${left.toLocaleString('en-US')} tag numbers are left before 999-000.`;
		}
		return null;
	}

	/** Something is printing, here or elsewhere in this browser. */
	get printing(): boolean {
		return this.batch?.phase === 'printing' || this.#device.busy !== null;
	}

	/** The batch's rows and where each stands. */
	get rows(): BatchRow[] {
		const batch = this.batch;
		if (!batch?.pairs) return [];
		return batch.pairs.map((pair, index) => ({ pair, status: rowStatus(batch, index) }));
	}

	/** A failed batch with numbers left to print. */
	get canResume(): boolean {
		return this.batch?.phase === 'failed' && this.batch.pairs !== null;
	}

	/** Print a new batch: reserve all its numbers at once, then print each row. */
	async print(): Promise<void> {
		if (this.printing || this.disabledReason) return;
		const pairs = this.#settings.reserve(this.tagCount).then(pairUp);
		await this.#run('new', pairs, 0);
	}

	/** Resume a failed batch from the failed row, with the same numbers. */
	async resume(): Promise<void> {
		const batch = this.batch;
		if (this.printing || !batch?.pairs || batch.phase !== 'failed') return;
		await this.#run(batch.kind, batch.pairs, batch.printed);
	}

	/** Stop a failed batch here: the rows not printed stay gaps. */
	stopHere(): void {
		if (this.batch?.phase !== 'failed') return;
		this.batch.phase = 'stopped';
		this.batch.error = null;
	}

	/** Reprint last: the last print's numbers again, with progress. Reserves nothing. */
	async reprintLast(): Promise<void> {
		const last = this.#tagPrint.lastPrint;
		if (this.printing || !last) return;
		await this.#run('reprint', last, 0);
	}

	async #run(
		kind: Batch['kind'],
		pairs: TagPair[] | Promise<TagPair[]>,
		fromRow: number
	): Promise<void> {
		this.batch = {
			kind,
			pairs: Array.isArray(pairs) ? pairs : null,
			printed: fromRow,
			phase: 'printing',
			error: null,
		};
		const batch = this.batch;
		try {
			const run = await this.#tagPrint.print(
				Array.isArray(pairs)
					? pairs
					: pairs.then((reserved) => {
							batch.pairs = reserved;
							return reserved;
						}),
				{ fromRow, onRowPrinted: (row) => (batch.printed = row + 1) }
			);
			batch.phase = 'done';
			const tags = run.pairs.length * 2;
			const verb = kind === 'reprint' ? 'Reprinted' : 'Printed';
			showToast(`${verb} ${tags} tags: ${describeTags(run.pairs)}`, 'success');
		} catch (error) {
			batch.phase = 'failed';
			batch.error = reason(error);
			if (error instanceof TagPrintError) {
				batch.pairs = error.pairs;
				batch.printed = error.failedRow;
			}
		}
	}
}

function rowStatus(batch: Batch, index: number): RowStatus {
	if (index < batch.printed) return 'printed';
	if (index > batch.printed) return batch.phase === 'stopped' ? 'skipped' : 'waiting';
	switch (batch.phase) {
		case 'printing':
			return 'printing';
		case 'failed':
			return 'failed';
		case 'stopped':
			return 'skipped';
		default:
			return 'printed';
	}
}

export const printTags = new PrintTagsService(tagPrint, printerSettings, printerDevice);
