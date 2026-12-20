/**
 * PrintTagsService - the Print spare tags screen (`/print-tags`).
 *
 * Choose a row count (one row is two tags), see the range, print the batch: all its numbers are
 * reserved at once, then each row prints as one job with progress. On a failure the batch stops
 * at the failed row: Resume prints the rest with the same numbers, Stop here leaves them as
 * gaps (and only the printed rows stay the last print); a new batch waits until one of the two.
 * Reprint last prints the last print again with the same progress. Printing itself goes
 * through the shared pipeline (`tagPrint`); this only keeps the screen's state.
 */

import { showToast } from '$lib/stores/ui.svelte';
import { AUTOMATIC_ZONE_START, formatAssetId } from '$lib/utils/assetId';
import { errorMessage } from '$lib/utils/errorMessage';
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

/** How many tag numbers are left before 999-000, in words (the server says it the same way). */
export function numbersLeft(left: number): string {
	if (left <= 0) return 'No tag numbers are left before 999-000';
	return `Only ${left.toLocaleString('en-US')} tag ${left === 1 ? 'number is' : 'numbers are'} left before 999-000`;
}

export class PrintTagsService {
	rowCount = $state(DEFAULT_ROWS);
	/** The batch printing or last printed on this screen; null before the first. */
	batch = $state<Batch | null>(null);

	readonly #tagPrint: Pick<TagPrintService, 'print' | 'lastPrint' | 'rememberLastPrint'>;
	readonly #settings: Pick<PrinterSettingsService, 'state' | 'printDisabledReason' | 'reserve'>;
	readonly #device: Pick<PrinterDeviceService, 'busy'>;

	constructor(
		tagPrint: Pick<TagPrintService, 'print' | 'lastPrint' | 'rememberLastPrint'>,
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

	/** Where the next batch starts: past Homebox's highest tag number, as the reservation does. */
	get #first(): number | null {
		return this.#settings.state?.reserve_from ?? null;
	}

	/** The batch fits below 999-000. */
	get #fits(): boolean {
		const first = this.#first;
		return first !== null && first + this.tagCount <= AUTOMATIC_ZONE_START;
	}

	/**
	 * The numbers the next batch takes ("001-281 to 001-300"); null until the number is set and
	 * when the batch would reach 999-000.
	 */
	get range(): string | null {
		const first = this.#first;
		if (first === null || !this.#fits) return null;
		return `${formatAssetId(first)} to ${formatAssetId(first + this.tagCount - 1)}`;
	}

	/** Why Print is disabled; null when the batch can print. */
	get disabledReason(): string | null {
		const reason = this.#settings.printDisabledReason;
		if (reason) return reason;
		if (this.batch?.phase === 'failed' && this.canResume) return 'Resume or Stop here first.';
		const first = this.#first;
		if (first !== null && !this.#fits) return `${numbersLeft(AUTOMATIC_ZONE_START - first)}.`;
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
		const batch = this.batch;
		if (batch?.phase !== 'failed') return;
		batch.phase = 'stopped';
		batch.error = null;
		// Reprint last now means what actually printed, not the gaps.
		if (batch.pairs) this.#tagPrint.rememberLastPrint(batch.pairs.slice(0, batch.printed));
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
		const before = this.batch === null ? null : { ...this.batch };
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
			if (error instanceof TagPrintError && error.failure === 'dismissed') {
				// No printer chosen: nothing was tried, so the screen stays as it was.
				this.batch = before;
				return;
			}
			batch.phase = 'failed';
			batch.error = errorMessage(error, 'Printing failed');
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
