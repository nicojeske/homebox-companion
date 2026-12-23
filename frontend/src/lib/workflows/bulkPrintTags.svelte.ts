/**
 * BulkPrintTagsService - bulk Print tags (spec #44, Selection) and its Sticking list.
 *
 * Every selected item prints a tag, in list order: untagged items take the next numbers, tagged
 * items reprint their own. Tags go in rows of two; an odd count ends with a spare tag. All new
 * numbers (and the spare's) are reserved once at the start. A new asset ID is written to its item
 * only once the row carrying it was sent, so a failed print never tags an item. On a failure the
 * run stops: Resume prints from the failed row with the same numbers, Stop here leaves the rest
 * untagged and their numbers as gaps. Afterwards the Sticking list names each printed tag in
 * print order until it is closed. Printing itself is the shared pipeline (`tagPrint`); there is
 * no Undo.
 */

import { items as itemsApi } from '$lib/api/items';
import { refreshAfterItemWrite } from '$lib/services/itemStateChange';
import { showToast } from '$lib/stores/ui.svelte';
import { assetIdNumber, formatAssetId, isTagged } from '$lib/utils/assetId';
import { errorMessage } from '$lib/utils/errorMessage';
import {
	PRINT_DISABLED_NOT_SET,
	printerSettings,
	type PrinterSettingsService,
} from './printerSettings.svelte';
import {
	TagPrintError,
	describeTags,
	pairUp,
	tagPrint,
	type TagPair,
	type TagPrintService,
} from './tagPrint.svelte';

/** 50 rows of two tags. */
export const MAX_ITEMS = 100;
export const TOO_MANY_MESSAGE = `Select at most ${MAX_ITEMS} items to print`;

/** What the runner needs of an item. */
export interface PrintTarget {
	id: string;
	name: string;
	photoId: string | null;
	/** Homebox's asset ID text; null or an automatic-zone ID means untagged. */
	assetId: string | null;
}

/** One printed tag: an item's, or the spare partner (no item). */
export interface AssetTagEntry {
	itemId: string | null;
	name: string;
	photoId: string | null;
	number: number;
	spare: boolean;
	/** A new number the item gets once its row is sent; false for a reprint and the spare. */
	assign: boolean;
	row: number;
	/** Why writing the number to the item failed, if it did. */
	writeError: string | null;
}

export interface BulkPrintRun {
	/** Reserving numbers, printing, stopped at a failed row, finished, or stopped by the user. */
	phase: 'printing' | 'failed' | 'done' | 'stopped';
	/** Null while the numbers are being reserved. */
	entries: AssetTagEntry[] | null;
	pairs: TagPair[] | null;
	/** Rows sent so far, which is also the next row's index. */
	printed: number;
	error: string | null;
}

export interface Refusal {
	message: string;
	/** Offer the link to Settings → Printer. */
	settingsLink: boolean;
	/** The printer settings didn't load: offer Retry (`retryLoad`). */
	retry?: boolean;
	/** The settings arrived after the click: offer Print tags (`printNow`, a new gesture). */
	ready?: boolean;
}

/** The printer settings as bulk Print tags needs them. */
export type BulkPrintSettings = Pick<PrinterSettingsService, 'reserve' | 'printDisabledReason'> & {
	/** False until the settings were read once; a direct open may not have read them yet. */
	readonly loaded: boolean;
	readonly loadFailed: boolean;
	load(): Promise<void>;
};

/** What to print: the items, or how to read them as they are when the printing starts. */
export type PrintSource = readonly PrintTarget[] | (() => Promise<readonly PrintTarget[]>);

/** A run that waits for the settings to load. */
interface HeldRun {
	source: PrintSource;
	onsettled: ((printedIds: string[]) => void) | undefined;
	count: number;
}

export interface BulkPrintDeps {
	tagPrint: Pick<TagPrintService, 'print' | 'rememberLastPrint' | 'lastPrint'>;
	settings: BulkPrintSettings;
	writeAssetId: (itemId: string, assetId: string) => Promise<unknown>;
	/** Called once a run's writes are over (refreshes Search and counts). */
	afterWrites: () => void;
}

export class BulkPrintTagsService {
	run = $state<BulkPrintRun | null>(null);
	#refused = $state<Refusal | null>(null);
	#held = $state.raw<HeldRun | null>(null);
	/** The sheet is showing: a refusal, a run in progress, or the Sticking list. */
	open = $state(false);

	readonly #deps: BulkPrintDeps;
	#writes: Promise<void>[] = [];
	/** The screen's callback for the current run, called once with the items whose tag was printed. */
	#onsettled: ((printedIds: string[]) => void) | undefined;

	constructor(deps: BulkPrintDeps) {
		this.#deps = deps;
	}

	/** Why nothing printed; while the settings load it follows what they turn out to say. */
	get refusal(): Refusal | null {
		if (!this.#held) return this.#refused;
		const reason = this.#deps.settings.printDisabledReason;
		if (reason === null) {
			return { message: 'The printer settings are loaded.', settingsLink: false, ready: true };
		}
		return {
			message: reason,
			settingsLink: reason === PRINT_DISABLED_NOT_SET,
			retry: this.#deps.settings.loadFailed,
		};
	}

	/** Load the printer settings again after a failed load. */
	retryLoad(): void {
		void this.#deps.settings.load();
	}

	/** Start the run that waited for the settings; call from the click. */
	async printNow(): Promise<void> {
		const held = this.#held;
		if (held) await this.start(held.source, held.onsettled, held.count);
	}

	get printing(): boolean {
		return this.run?.phase === 'printing';
	}

	get canResume(): boolean {
		return this.run?.phase === 'failed' && this.run.pairs !== null;
	}

	/** The printed tags in print order: the Sticking list. */
	get stickingList(): AssetTagEntry[] {
		const run = this.run;
		if (!run?.entries) return [];
		return run.entries.filter((entry) => entry.row < run.printed);
	}

	/**
	 * Start from the user's click (the printer picker needs the gesture). `source` may read the
	 * items from the server: that begins with the printing (also after waiting for the settings),
	 * the printer request still starts in the click, and the numbers are counted and reserved once
	 * the items are there. Then `count` is the number of items, for the refusals that need no reads.
	 */
	async start(
		source: PrintSource,
		onsettled?: (printedIds: string[]) => void,
		count: number = typeof source === 'function' ? 0 : source.length
	): Promise<void> {
		if (this.printing || count === 0) return;
		this.#refused = null;
		this.#held = null;
		this.#onsettled = onsettled;
		if (count > MAX_ITEMS) return this.#refuse(TOO_MANY_MESSAGE, false);
		const reason = this.#deps.settings.printDisabledReason;
		if (reason && !this.#deps.settings.loaded) {
			this.#held = { source, onsettled, count };
			this.open = true;
			this.retryLoad();
			return;
		}
		if (reason) return this.#refuse(reason, reason === PRINT_DISABLED_NOT_SET);

		this.run = { phase: 'printing', entries: null, pairs: null, printed: 0, error: null };
		// Read it back: only the state proxy is reactive.
		const run = this.run;
		this.open = true;
		const targets = typeof source === 'function' ? source() : Promise.resolve(source);
		const pairs = targets.then(async (known) => {
			const untagged = known.filter((t) => !isTagged(t.assetId)).length;
			const spares = known.length % 2;
			const reserved =
				untagged + spares > 0 ? await this.#deps.settings.reserve(untagged + spares) : [];
			run.entries = entriesFor(known, reserved);
			run.pairs = pairUp(run.entries.map((e) => e.number));
			return run.pairs;
		});
		await this.#print(run, pairs, 0);
	}

	/** Resume from the failed row with the same numbers. */
	async resume(): Promise<void> {
		const run = this.run;
		if (!run || run.phase !== 'failed' || !run.pairs) return;
		run.phase = 'printing';
		run.error = null;
		await this.#print(run, run.pairs, run.printed);
	}

	/** Stop here: the rows not printed stay untagged and their numbers gaps. */
	stopHere(): void {
		const run = this.run;
		if (run?.phase !== 'failed') return;
		run.phase = 'stopped';
		run.error = null;
		this.#settle(run);
		// Reprint last now means what actually printed, not the gaps.
		if (run.pairs) this.#deps.tagPrint.rememberLastPrint(run.pairs.slice(0, run.printed));
	}

	/** Reprint last: the whole last run, spare included. Writes nothing. */
	async reprintLast(): Promise<void> {
		const last = this.#deps.tagPrint.lastPrint;
		if (this.printing || !last) return;
		try {
			const result = await this.#deps.tagPrint.print(last);
			showToast(`Reprinted ${describeTags(result.pairs)}`, 'success');
		} catch {
			// The pipeline already toasted the failure.
		}
	}

	close(): void {
		if (this.printing) return;
		// Closing a failed run is Stop here: what was not printed stays selected.
		if (this.run?.phase === 'failed') this.#settle(this.run);
		this.open = false;
		this.#refused = null;
		this.#held = null;
		this.run = null;
	}

	#refuse(message: string, settingsLink: boolean): void {
		this.#refused = { message, settingsLink };
		this.open = true;
	}

	async #print(
		run: BulkPrintRun,
		pairs: TagPair[] | Promise<TagPair[]>,
		fromRow: number
	): Promise<void> {
		const before = this.run === run && fromRow === 0 ? null : undefined;
		try {
			await this.#deps.tagPrint.print(pairs, {
				fromRow,
				onRowPrinted: (row) => {
					run.printed = row + 1;
					this.#writeRow(run, row);
				},
			});
			await this.#settleWrites();
			run.phase = 'done';
			this.#settle(run);
		} catch (error) {
			await this.#settleWrites();
			if (error instanceof TagPrintError && error.failure === 'dismissed') {
				// No printer chosen: nothing was tried. A first attempt leaves no run behind.
				if (before === null) {
					this.run = null;
					this.open = false;
				} else {
					run.phase = 'failed';
				}
				return;
			}
			run.phase = 'failed';
			run.error = errorMessage(error, 'Printing failed');
			if (error instanceof TagPrintError) {
				if (error.pairs) run.pairs = error.pairs;
				run.printed = error.failedRow;
			}
		}
	}

	/** Tell the screen once which items printed: those in rows sent; the others stay selected. */
	#settle(run: BulkPrintRun): void {
		const onsettled = this.#onsettled;
		this.#onsettled = undefined;
		if (!onsettled) return;
		const printed = (run.entries ?? [])
			.filter((e) => e.row < run.printed && e.itemId !== null)
			.map((e) => e.itemId as string);
		onsettled(printed);
	}

	/** Write each new number of a sent row; a failed write is listed, never aborts printing. */
	#writeRow(run: BulkPrintRun, row: number): void {
		for (const entry of run.entries ?? []) {
			if (entry.row !== row || !entry.assign || entry.itemId === null) continue;
			const itemId = entry.itemId;
			this.#writes.push(
				this.#deps
					.writeAssetId(itemId, formatAssetId(entry.number))
					.then(() => undefined)
					.catch((error) => {
						entry.writeError = errorMessage(error, 'The number was not saved');
					})
			);
		}
	}

	async #settleWrites(): Promise<void> {
		const writes = this.#writes;
		this.#writes = [];
		if (writes.length === 0) return;
		await Promise.all(writes);
		this.#deps.afterWrites();
	}
}

/** Items in list order with their numbers, then the spare if the count is odd. */
function entriesFor(targets: readonly PrintTarget[], reserved: readonly number[]): AssetTagEntry[] {
	const fresh = [...reserved];
	const entries: AssetTagEntry[] = targets.map((target) => {
		const assign = !isTagged(target.assetId);
		return {
			itemId: target.id,
			name: target.name,
			photoId: target.photoId,
			number: assign ? (fresh.shift() as number) : assetIdNumber(target.assetId),
			spare: false,
			assign,
			row: 0,
			writeError: null,
		};
	});
	if (entries.length % 2 === 1) {
		entries.push({
			itemId: null,
			name: 'spare',
			photoId: null,
			number: fresh.shift() as number,
			spare: true,
			assign: false,
			row: 0,
			writeError: null,
		});
	}
	entries.forEach((entry, i) => (entry.row = Math.floor(i / 2)));
	return entries;
}

/** The shared printer settings, for both bulk print services (the sheet's and Print n). */
export const bulkPrintSettings: BulkPrintSettings = {
	reserve: (count) => printerSettings.reserve(count),
	get printDisabledReason() {
		return printerSettings.printDisabledReason;
	},
	get loaded() {
		return !printerSettings.printingAvailable || printerSettings.state !== null;
	},
	get loadFailed() {
		return printerSettings.loadError !== null;
	},
	load: () => printerSettings.ensureLoaded(),
};

export const bulkPrintTags = new BulkPrintTagsService({
	tagPrint,
	settings: bulkPrintSettings,
	writeAssetId: (itemId, assetId) => itemsApi.putAssetId(itemId, assetId),
	afterWrites: refreshAfterItemWrite,
});
