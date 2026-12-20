/**
 * PrinterSettingsService - the shared printer settings and the "can print" state.
 *
 * Owns what the server keeps for printing (the Next tag number, the roll settings) and what
 * follows from it. Settings > Printer edits it; every print spot (Print tags, the item page,
 * the sidebar status line) reads `canPrint` / `printDisabledReason`, `roll` and `warnings`
 * from here and reserves numbers through `reserve`. The rules themselves live on the server
 * (`server/services/printer_settings.py`).
 */

import { ApiError } from '$lib/api/client';
import { CONFIRM_REQUIRED_STATUS, printer, type PrinterState } from '$lib/api/printer';
import { printerTransport } from '$lib/printer/transport';
import {
	DEFAULT_ROLL_SETTINGS,
	rollGeometry,
	type RollGeometry,
	type RollSettings,
} from '$lib/printer/rollGeometry';
import {
	AUTOMATIC_ZONE_START,
	TAG_NUMBER_MAX,
	assetIdNumber,
	formatAssetId,
} from '$lib/utils/assetId';
import { settingsLogger as log } from '$lib/utils/logger';

/** Why every print action is disabled until the Next tag number is set. */
export const PRINT_DISABLED_NOT_SET = 'Set the Next tag number in Settings → Printer';

/** Why every print action is hidden in a browser without Web Serial (or Web Bluetooth). */
export const PRINTING_NEEDS_CHROME =
	'Printing needs Chrome or Edge: this browser cannot reach the printer.';

/** Warn once fewer than this many tag numbers remain (the server's RUNNING_LOW_BELOW). */
const RUNNING_LOW_BELOW = 10_000;

const NOT_A_TAG_NUMBER = `Enter a tag number from ${formatAssetId(1)} to ${formatAssetId(TAG_NUMBER_MAX)}`;

export type PrinterWarningKind = 'ceiling' | 'running-low' | 'not-set';

export interface PrinterWarning {
	kind: PrinterWarningKind;
	message: string;
}

/** How a change to the Next tag number ended. */
export type SetOutcome = 'saved' | 'needs-confirm' | 'refused';

function errorMessage(error: unknown, fallback: string): string {
	return error instanceof Error && error.message ? error.message : fallback;
}

export interface PrinterSettingsOptions {
	/** Whether this browser can reach the printer; detected from the browser by default. */
	printingAvailable?: boolean;
}

export class PrinterSettingsService {
	/**
	 * Whether this browser has a way to reach the printer (Web Serial or Web Bluetooth). Where it is
	 * false every print action hides, rather than showing disabled.
	 */
	readonly printingAvailable: boolean;

	/** The server's printer settings; null until loaded. */
	state = $state<PrinterState | null>(null);
	loading = $state(false);
	loadError = $state<string | null>(null);

	saving = $state(false);
	/** Why the last change to the Next tag number was refused. */
	saveError = $state<string | null>(null);
	rollSaving = $state(false);
	/** Why the last save of the roll settings failed. */
	rollError = $state<string | null>(null);
	/** A backward move waiting for its confirm. */
	pendingBackward = $state<number | null>(null);

	constructor(options: PrinterSettingsOptions = {}) {
		this.printingAvailable = options.printingAvailable ?? printerTransport() !== null;
	}

	/** Printing works in a browser that can reach the printer, once the Next tag number is set. */
	get canPrint(): boolean {
		return this.printingAvailable && this.state?.is_set === true;
	}

	/** What a disabled print action says; null when printing works. */
	get printDisabledReason(): string | null {
		if (!this.printingAvailable) return PRINTING_NEEDS_CHROME;
		return this.canPrint ? null : PRINT_DISABLED_NOT_SET;
	}

	/** The shared roll settings: the server's once loaded, the defaults until then. */
	get roll(): RollSettings {
		return this.state?.roll ?? DEFAULT_ROLL_SETTINGS;
	}

	/** The roll settings as the tag renderer's geometry. */
	get rollGeometry(): RollGeometry {
		return rollGeometry(this.roll);
	}

	/** The warnings Settings > Printer shows (and the sidebar status line reflects). */
	get warnings(): PrinterWarning[] {
		const state = this.state;
		if (!state) return [];
		const warnings: PrinterWarning[] = [];
		if (state.ceiling_warning && state.highest_asset_id !== null) {
			warnings.push({
				kind: 'ceiling',
				message:
					`Homebox's highest asset ID is ${formatAssetId(state.highest_asset_id)}, below 999-000. ` +
					'Automatic asset IDs can land on tag numbers that are still on the sheet.',
			});
		}
		if (state.running_low && state.next_tag_number !== null) {
			const left = AUTOMATIC_ZONE_START - state.next_tag_number;
			warnings.push({
				kind: 'running-low',
				message: `Fewer than 10,000 tag numbers left: ${left.toLocaleString('en-US')} before 999-000.`,
			});
		}
		if (!state.is_set) {
			warnings.push({
				kind: 'not-set',
				message: 'The Next tag number is not set, so printing is off.',
			});
		}
		return warnings;
	}

	#loadOnce: Promise<void> | null = null;

	/** Load unless already loaded or loading: for print spots that only need `canPrint`. */
	ensureLoaded(): Promise<void> {
		if (this.state) return Promise.resolve();
		this.#loadOnce ??= this.load().finally(() => {
			this.#loadOnce = null;
		});
		return this.#loadOnce;
	}

	/** (Re)load from the server; Settings > Printer does this on every visit. */
	async load(): Promise<void> {
		this.loading = true;
		this.loadError = null;
		try {
			this.state = await printer.get();
		} catch (error) {
			log.error('Failed to load printer settings:', error);
			this.loadError = errorMessage(error, "Printer settings didn't load");
		} finally {
			this.loading = false;
		}
	}

	/** Set the Next tag number from what was typed: `001-281`, `1281` or `a1281`. */
	async setNextTagNumberFromText(text: string): Promise<SetOutcome> {
		const trimmed = text.trim();
		const value = /^a?[\d-]+$/i.test(trimmed) ? assetIdNumber(trimmed) : 0;
		if (value < 1 || value > TAG_NUMBER_MAX) {
			this.saveError = NOT_A_TAG_NUMBER;
			return 'refused';
		}
		return this.setNextTagNumber(value);
	}

	/**
	 * Set the Next tag number. A backward move comes back as 'needs-confirm' with
	 * `pendingBackward` set: show the confirm, then `confirmBackward` or `cancelBackward`.
	 */
	async setNextTagNumber(value: number, confirm = false): Promise<SetOutcome> {
		this.saving = true;
		this.saveError = null;
		try {
			this.state = await printer.setNextTagNumber(value, confirm);
			this.pendingBackward = null;
			return 'saved';
		} catch (error) {
			if (error instanceof ApiError && error.status === CONFIRM_REQUIRED_STATUS) {
				this.pendingBackward = value;
				return 'needs-confirm';
			}
			this.pendingBackward = null;
			this.saveError = errorMessage(error, "The Next tag number didn't save");
			return 'refused';
		} finally {
			this.saving = false;
		}
	}

	async confirmBackward(): Promise<SetOutcome> {
		if (this.pendingBackward === null) return 'refused';
		return this.setNextTagNumber(this.pendingBackward, true);
	}

	cancelBackward(): void {
		this.pendingBackward = null;
	}

	/** Save the shared roll settings: the next print and Test print on every device use them. */
	async setRoll(roll: RollSettings): Promise<boolean> {
		this.rollSaving = true;
		this.rollError = null;
		try {
			this.state = await printer.setRoll(roll);
			return true;
		} catch (error) {
			this.rollError = errorMessage(error, "The roll settings didn't save");
			return false;
		} finally {
			this.rollSaving = false;
		}
	}

	/** Back to the defaults (58 / 16 / 75 / 6 / 1), saved for every device. */
	resetRoll(): Promise<boolean> {
		return this.setRoll({ ...DEFAULT_ROLL_SETTINGS });
	}

	/**
	 * Reserve `count` consecutive tag numbers for one print (they count as used from now on).
	 * Throws the server's refusal (unset, or 999-000 reached) as an ApiError.
	 */
	async reserve(count: number): Promise<number[]> {
		const reservation = await printer.reserve(count);
		if (this.state) {
			const next = reservation.next_tag_number;
			this.state = {
				...this.state,
				next_tag_number: next,
				is_set: true,
				running_low: AUTOMATIC_ZONE_START - next < RUNNING_LOW_BELOW,
			};
		}
		return reservation.numbers;
	}
}

export const printerSettings = new PrinterSettingsService();
