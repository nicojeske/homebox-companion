/**
 * PrinterDeviceService - this browser's printer: which M110 is set up here, over which
 * transport, its last battery reading, and printing rows on it.
 *
 * Per browser, unlike `printerSettings` (the server's Next tag number and roll settings, shared
 * by every device). Settings > Printer sets the printer up, forgets it and runs the Test print;
 * the sidebar status line reads `paired` and `battery`; every print spot prints through `print`.
 * Connect per print: the link opens when printing starts and closes after the last row, so
 * another device can print next.
 */

import type { Bitmap } from '$lib/printer/bitmap';
import { PrintError, printRows, type PrintOptions, type PrintOutcome } from '$lib/printer/driver';
import {
	PickerDismissedError,
	type PrinterTransport,
	type PrinterTransportAdapter,
} from '$lib/printer/link';
import type { RollGeometry } from '$lib/printer/rollGeometry';
import { printerTransport } from '$lib/printer/transport';
import { browserStorage } from '$lib/utils/browserStorage';
import { errorMessage } from '$lib/utils/errorMessage';
import { createLogger } from '$lib/utils/logger';
import { printerSettings, type PrinterSettingsService } from './printerSettings.svelte';

const log = createLogger({ prefix: 'Printer' });

/** Local storage key for this browser's printer and its last battery reading. */
export const PRINTER_STORAGE_KEY = 'hbc-printer';

export interface PairedPrinter {
	name: string;
	transport: PrinterTransport;
}

export interface BatteryReading {
	percent: number;
	/** When the reading was taken (ms since the epoch). */
	at: number;
}

interface StoredPrinter {
	paired: PairedPrinter | null;
	battery: BatteryReading | null;
}

/** The browser parts the service needs, injectable for tests. */
export interface PrinterDeviceEnv {
	storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
	/** How this browser reaches the printer; null when it cannot. */
	transport: PrinterTransportAdapter | null;
	/** Draws the Test print row (the renderer is loaded on demand: it is large). */
	renderTestRow: (roll: RollGeometry) => Promise<Bitmap>;
	/** Draws the Ruler print row (dot ruler across the head, no tag). */
	renderRulerRow: (roll: RollGeometry) => Promise<Bitmap>;
	doneTimeoutMs?: number;
	batteryTimeoutMs?: number;
}

function readStored(storage: PrinterDeviceEnv['storage']): StoredPrinter {
	try {
		const parsed = JSON.parse(storage?.getItem(PRINTER_STORAGE_KEY) ?? 'null');
		return {
			paired: typeof parsed?.paired?.name === 'string' ? parsed.paired : null,
			battery: typeof parsed?.battery?.percent === 'number' ? parsed.battery : null,
		};
	} catch {
		return { paired: null, battery: null };
	}
}

export class PrinterDeviceService {
	/** The printer set up in this browser; null until Set up or a first print picks one. */
	paired = $state<PairedPrinter | null>(null);
	/** The last battery reading, taken after a print. */
	battery = $state<BatteryReading | null>(null);
	/** What is going on: Set up waiting on the picker, or a print. */
	busy = $state<'setting-up' | 'printing' | null>(null);
	/** Why the last Set up, Forget or Test print failed; cleared when the next one starts. */
	error = $state<string | null>(null);

	readonly #env: PrinterDeviceEnv;
	readonly #settings: Pick<PrinterSettingsService, 'roll' | 'rollGeometry'>;

	constructor(
		env: PrinterDeviceEnv,
		settings: Pick<PrinterSettingsService, 'roll' | 'rollGeometry'>
	) {
		this.#env = env;
		this.#settings = settings;
		const stored = readStored(env.storage);
		// A printer chosen over another transport (the browser gained Web Serial since) was never
		// chosen over this one: the next print shows the picker, so it is not set up here.
		this.paired = stored.paired?.transport === env.transport?.transport ? stored.paired : null;
		this.battery = stored.battery;
	}

	/** The transport in use; null in a browser that cannot print. */
	get transport(): PrinterTransport | null {
		return this.#env.transport?.transport ?? null;
	}

	/** "Web Serial" or "Web Bluetooth" (the transport in use); null in a browser that cannot print. */
	get transportLabel(): string | null {
		return this.#env.transport?.label ?? null;
	}

	/** Set up: open the picker and remember the chosen printer in this browser. */
	async setUp(): Promise<void> {
		const transport = this.#env.transport;
		if (!transport || this.busy) return;
		this.busy = 'setting-up';
		this.error = null;
		try {
			const name = await transport.pick();
			this.#remember({ name, transport: transport.transport });
		} catch (error) {
			if (!(error instanceof PickerDismissedError)) {
				log.error('Printer set up failed:', error);
				this.error = errorMessage(error, "The printer couldn't be set up");
			}
		} finally {
			this.busy = null;
		}
	}

	/** Forget: this browser drops the printer, so the next print shows the picker. */
	async forget(): Promise<void> {
		this.error = null;
		try {
			await this.#env.transport?.forget();
		} catch (error) {
			log.warn('Forgetting the printer port failed:', error);
		}
		this.paired = null;
		this.battery = null;
		this.#store();
	}

	/**
	 * Print `rows`, one job each, with the shared roll settings. Call it straight from the user's
	 * click (the picker may show) and pass rows that still need drawing or reserving as a
	 * promise: the link connects first. Rejects with a PrintError naming where it stopped; throws
	 * if a print is already running or the browser cannot print.
	 */
	async print(
		rows: Bitmap[] | Promise<Bitmap[]>,
		options: Pick<PrintOptions, 'onRowPrinted' | 'firstRow'> = {}
	): Promise<PrintOutcome> {
		const transport = this.#env.transport;
		if (!transport) throw new Error('This browser cannot reach the printer');
		if (this.busy) throw new Error('The printer is busy');
		this.busy = 'printing';
		try {
			const outcome = await printRows(transport.link(), rows, this.#settings.roll, {
				...options,
				onConnected: (name) => this.#remember({ name, transport: transport.transport }),
				doneTimeoutMs: this.#env.doneTimeoutMs,
				batteryTimeoutMs: this.#env.batteryTimeoutMs,
			});
			if (outcome.battery !== null) {
				this.battery = { percent: outcome.battery, at: Date.now() };
				this.#store();
			}
			return outcome;
		} finally {
			this.busy = null;
		}
	}

	/**
	 * Test print: the label frames and the 000-000 sample tag. Never touches the Next tag number.
	 * Resolves true once the row went out; false when it failed (see `error`) or another print ran.
	 */
	testPrint(): Promise<boolean> {
		return this.#printSample(this.#env.renderTestRow, 'The Test print failed');
	}

	/**
	 * Ruler print: one row with a dot ruler across the whole head and no tag, to find a new
	 * x-offset. Never reserves a number, so it works before the Next tag number is set. Resolves
	 * like `testPrint`.
	 */
	rulerPrint(): Promise<boolean> {
		return this.#printSample(this.#env.renderRulerRow, 'The Ruler print failed');
	}

	async #printSample(
		render: (roll: RollGeometry) => Promise<Bitmap>,
		fallback: string
	): Promise<boolean> {
		if (this.busy) return false;
		this.error = null;
		try {
			const row = render(this.#settings.rollGeometry);
			await this.print(row.then((r) => [r]));
			return true;
		} catch (error) {
			if (!(error instanceof PrintError)) log.error(`${fallback}:`, error);
			this.error = errorMessage(error, fallback);
			return false;
		}
	}

	#remember(paired: PairedPrinter): void {
		this.paired = paired;
		this.#store();
	}

	#store(): void {
		const value: StoredPrinter = { paired: this.paired, battery: this.battery };
		try {
			this.#env.storage?.setItem(PRINTER_STORAGE_KEY, JSON.stringify(value));
		} catch {
			// Private mode or full storage: the printer is just not remembered.
		}
	}
}

export const printerDevice = new PrinterDeviceService(
	{
		storage: browserStorage(),
		transport: printerTransport(),
		renderTestRow: async (roll) => (await import('$lib/printer/tagRow')).renderTestRow(roll),
		renderRulerRow: async (roll) => (await import('$lib/printer/tagRow')).renderRulerRow(roll),
	},
	printerSettings
);
