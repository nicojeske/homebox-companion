/**
 * TagPrintService - the shared print pipeline for asset tags.
 *
 * Every print spot (Print tags, the item page, and later quick-add, Cleanup and onboarding)
 * prints tag numbers through `print`: it takes the numbers as pairs (one pair is one row of two
 * labels), draws each row, sends it as one job on this browser's printer, reports progress per
 * row, remembers the numbers for Reprint last, and turns a failure into a toast that names the
 * numbers and offers Reprint last. Reserving numbers is the caller's job
 * (`printerSettings.reserve`): pass the reservation as a promise so the printer connects first,
 * inside the user's click.
 *
 * ```ts
 * // Print tag on the item page: one row, the first number goes to the item once it printed.
 * const pairs = printerSettings.reserve(2).then(pairUp);
 * const { pairs: [[tag]] } = await tagPrint.print(pairs);
 * await writeAssetId(item, tag);
 * ```
 */

import type { Bitmap } from '$lib/printer/bitmap';
import { PrintError, type PrintFailure } from '$lib/printer/driver';
import type { RollGeometry } from '$lib/printer/rollGeometry';
import { showToast } from '$lib/stores/ui.svelte';
import { formatAssetId } from '$lib/utils/assetId';
import { createLogger } from '$lib/utils/logger';
import { printerDevice, type PrinterDeviceService } from './printerDevice.svelte';
import { printerSettings, type PrinterSettingsService } from './printerSettings.svelte';

const log = createLogger({ prefix: 'TagPrint' });

/** Local storage key for the numbers of this browser's last print (Reprint last). */
export const LAST_PRINT_STORAGE_KEY = 'hbc-last-print';

/** How long a failure toast stays, so there is time to press Reprint last. */
const FAILURE_TOAST_MS = 10_000;

/** One printed row: the tag numbers of its left and right label. */
export type TagPair = readonly [left: number, right: number];

/** Pair reserved numbers up into rows: [1, 2, 3, 4] -> [[1, 2], [3, 4]]. Needs an even count. */
export function pairUp(numbers: readonly number[]): TagPair[] {
	if (numbers.length % 2 !== 0) throw new RangeError('Tag numbers print in pairs');
	const pairs: TagPair[] = [];
	for (let i = 0; i < numbers.length; i += 2) pairs.push([numbers[i], numbers[i + 1]]);
	return pairs;
}

/**
 * The numbers of a print in words: "001-281 to 001-300" for a run of three or more,
 * "001-281 and 001-282" for two, else a list.
 */
export function describeTags(pairs: readonly TagPair[]): string {
	const numbers = pairs.flat();
	const consecutive = numbers.every((n, i) => i === 0 || n === numbers[i - 1] + 1);
	const formatted = numbers.map(formatAssetId);
	if (formatted.length === 2) return `${formatted[0]} and ${formatted[1]}`;
	if (consecutive && formatted.length > 2) return `${formatted[0]} to ${formatted.at(-1)}`;
	return formatted.join(', ');
}

/** A print that did not finish. */
export class TagPrintError extends Error {
	constructor(
		message: string,
		/** Where it stopped: the driver's failure kind, or 'prepare' (reserving or drawing). */
		readonly failure: PrintFailure | 'prepare',
		/** The numbers of the print; null when they never came (the reservation failed). */
		readonly pairs: TagPair[] | null,
		/** Index of the row that failed (rows before it printed); 0 before anything printed. */
		readonly failedRow: number,
		options?: ErrorOptions
	) {
		super(message, options);
		this.name = 'TagPrintError';
	}
}

export interface TagPrintOptions {
	/** Print from this row on (Resume): earlier rows already printed. Default 0. */
	fromRow?: number;
	/** Called once a row is confirmed printed, with its index in `pairs`. */
	onRowPrinted?: (row: number) => void;
}

export interface TagPrintRun {
	pairs: TagPair[];
	printerName: string;
}

/** The browser parts the service needs, injectable for tests. */
export interface TagPrintEnv {
	storage: Pick<Storage, 'getItem' | 'setItem'> | null;
	/** Draws one row (the renderer is loaded on demand: it is large). */
	renderRow: (pair: TagPair, roll: RollGeometry) => Promise<Bitmap>;
}

function isPair(value: unknown): value is TagPair {
	return (
		Array.isArray(value) && value.length === 2 && value.every((n) => Number.isInteger(n) && n >= 0)
	);
}

function readLastPrint(storage: TagPrintEnv['storage']): TagPair[] | null {
	try {
		const parsed: unknown = JSON.parse(storage?.getItem(LAST_PRINT_STORAGE_KEY) ?? 'null');
		return Array.isArray(parsed) && parsed.length > 0 && parsed.every(isPair) ? parsed : null;
	} catch {
		return null;
	}
}

function reason(error: unknown): string {
	return error instanceof Error && error.message ? error.message : String(error);
}

export class TagPrintService {
	/** The numbers of this browser's last print, for Reprint last; null before any print. */
	lastPrint = $state<TagPair[] | null>(null);

	readonly #env: TagPrintEnv;
	readonly #device: Pick<PrinterDeviceService, 'print' | 'busy'>;
	readonly #settings: Pick<PrinterSettingsService, 'rollGeometry'>;

	constructor(
		env: TagPrintEnv,
		device: Pick<PrinterDeviceService, 'print' | 'busy'>,
		settings: Pick<PrinterSettingsService, 'rollGeometry'>
	) {
		this.#env = env;
		this.#device = device;
		this.#settings = settings;
		this.lastPrint = readLastPrint(env.storage);
	}

	/**
	 * Print `pairs`, one row each. Call it straight from the user's click and pass numbers that
	 * are still being reserved as a promise. The numbers are remembered for Reprint last as soon
	 * as they are known. On a failure a toast names them and offers Reprint last, and the
	 * returned promise rejects with a TagPrintError.
	 */
	async print(
		pairs: readonly TagPair[] | Promise<readonly TagPair[]>,
		options: TagPrintOptions = {}
	): Promise<TagPrintRun> {
		if (this.#device.busy) {
			// Buttons are disabled meanwhile; this guards a toast's Reprint last.
			const busy = new TagPrintError('The printer is busy with another print.', 'prepare', null, 0);
			this.#toast(busy);
			throw busy;
		}
		const fromRow = options.fromRow ?? 0;
		let known: TagPair[] | null = null;
		const rows = Promise.resolve(pairs).then(async (resolved) => {
			known = [...resolved];
			this.#remember(known);
			const roll = this.#settings.rollGeometry;
			// One at a time: drawing is quick, and the renderer loads its font only once.
			const drawn: Bitmap[] = [];
			for (const pair of known.slice(fromRow)) drawn.push(await this.#env.renderRow(pair, roll));
			return drawn;
		});
		try {
			const outcome = await this.#device.print(rows, {
				firstRow: fromRow,
				onRowPrinted: options.onRowPrinted,
			});
			return { pairs: known ?? [], printerName: outcome.printerName };
		} catch (error) {
			const failure = this.#failure(error, known, fromRow);
			this.#toast(failure);
			throw failure;
		}
	}

	/**
	 * Reprint last: print the last print's numbers again, then toast that it did. Reserves
	 * nothing and writes nothing to Homebox. Resolves with null when this browser has not
	 * printed yet.
	 */
	async reprintLast(options: Omit<TagPrintOptions, 'fromRow'> = {}): Promise<TagPrintRun | null> {
		const last = this.lastPrint;
		if (!last) return null;
		const run = await this.print(last, options);
		showToast(`Reprinted ${describeTags(run.pairs)}`, 'success');
		return run;
	}

	#failure(error: unknown, pairs: TagPair[] | null, fromRow: number): TagPrintError {
		if (error instanceof PrintError) {
			return new TagPrintError(error.message, error.failure, pairs, error.printedRows, {
				cause: error,
			});
		}
		log.error('Preparing the print failed:', error);
		return new TagPrintError(reason(error), 'prepare', pairs, fromRow, { cause: error });
	}

	#toast(failure: TagPrintError): void {
		const what = failure.pairs
			? `Printing ${describeTags(failure.pairs)} failed`
			: 'Printing failed';
		showToast(`${what}: ${failure.message}`, 'error', FAILURE_TOAST_MS, {
			action: failure.pairs
				? {
						label: 'Reprint last',
						// Its own failure toasts again, so nothing is left to catch here.
						run: () => void this.reprintLast().catch(() => {}),
					}
				: undefined,
		});
	}

	#remember(pairs: TagPair[]): void {
		this.lastPrint = pairs;
		try {
			this.#env.storage?.setItem(LAST_PRINT_STORAGE_KEY, JSON.stringify(pairs));
		} catch {
			// Private mode or full storage: Reprint last just isn't remembered across reloads.
		}
	}
}

function browserStorage(): TagPrintEnv['storage'] {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

export const tagPrint = new TagPrintService(
	{
		storage: browserStorage(),
		renderRow: async ([left, right], roll) =>
			(await import('$lib/printer/tagRow')).renderTagRow({ left, right, roll }),
	},
	printerDevice,
	printerSettings
);
