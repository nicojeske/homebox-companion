import type { Bitmap } from './bitmap';
import { PickerDismissedError, type PrinterLink } from './link';
import { buildM110Job } from './m110';
import { errorMessage } from '$lib/utils/errorMessage';
import type { RollSettings } from './rollGeometry';

/**
 * The M110 driver: prints rows over a printer link. Connect per print: the link opens here
 * and is closed after the last job (or the failure), so another device can print next.
 */

/** A 75-row job takes well under a second; the printer answers done once the label has fed. */
const DONE_TIMEOUT_MS = 8000;
const BATTERY_TIMEOUT_MS = 2000;

/** Where a print stopped. 'dismissed': the picker was closed without a choice, nothing was tried. */
export type PrintFailure = 'dismissed' | 'connect' | 'write' | 'no-reply' | 'rejected';

export class PrintError extends Error {
	constructor(
		readonly failure: PrintFailure,
		/**
		 * Rows that printed (confirmed done) before the failure; the failed row is this index.
		 * Counted from the start of the whole print, so a resumed print includes `firstRow`.
		 */
		readonly printedRows: number,
		message: string
	) {
		super(message);
		this.name = 'PrintError';
	}
}

export interface PrintOptions {
	/**
	 * Index of the first of `rows` in the whole print, when a print resumes part way through:
	 * row indexes in `onRowPrinted`, PrintError and messages count from the whole print.
	 */
	firstRow?: number;
	/** Called once a row is confirmed printed, with its index. */
	onRowPrinted?: (index: number) => void;
	/** Called once the link is open, with the printer's name. */
	onConnected?: (printerName: string) => void;
	doneTimeoutMs?: number;
	batteryTimeoutMs?: number;
}

export interface PrintOutcome {
	printerName: string;
	/** The battery reading taken after the print; null when the printer gave none. */
	battery: number | null;
}

/**
 * Print `rows`, one job each, waiting for the printer's done reply after every row.
 *
 * The link connects first: the picker may need the user's click, which only lasts a few
 * seconds, so pass rows that take a while (rendering, reserving numbers) as a promise and they
 * are awaited once the link is open. If that promise rejects, its error is rethrown as is.
 */
export async function printRows(
	link: PrinterLink,
	rows: Bitmap[] | Promise<Bitmap[]>,
	roll: Pick<RollSettings, 'speed' | 'density'>,
	options: PrintOptions = {}
): Promise<PrintOutcome> {
	const pendingRows = Promise.resolve(rows);
	// Awaited after connecting; keep a rejection meanwhile from counting as unhandled.
	pendingRows.catch(() => {});

	let printerName: string;
	try {
		printerName = await link.connect();
	} catch (error) {
		await link.close();
		if (error instanceof PickerDismissedError) {
			throw new PrintError('dismissed', 0, 'No printer was chosen.');
		}
		throw new PrintError(
			'connect',
			0,
			`Couldn't connect to the printer (${errorMessage(error, String(error))}). Check it is on and in range.`
		);
	}
	options.onConnected?.(printerName);

	try {
		const firstRow = options.firstRow ?? 0;
		for (const [offset, row] of (await pendingRows).entries()) {
			const index = firstRow + offset;
			const label = `row ${index + 1}`;
			try {
				await link.writeJob(buildM110Job(row, roll));
			} catch (error) {
				throw new PrintError(
					'write',
					index,
					`Sending ${label} to the printer failed (${errorMessage(error, String(error))}).`
				);
			}
			const reply = await link.waitForDone(options.doneTimeoutMs ?? DONE_TIMEOUT_MS);
			if (reply === 'rejected') {
				throw new PrintError('rejected', index, `The printer rejected ${label}.`);
			}
			if (reply === 'timeout') {
				throw new PrintError(
					'no-reply',
					index,
					`The printer didn't confirm ${label}. Check it is on and has labels.`
				);
			}
			options.onRowPrinted?.(index);
		}
		const battery = link.isOpen
			? await link.queryBattery(options.batteryTimeoutMs ?? BATTERY_TIMEOUT_MS)
			: null;
		return { printerName, battery };
	} finally {
		await link.close();
	}
}
