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
	ROLL_KEYS,
	rollFieldError,
	rollGeometry,
	type RollGeometry,
	type RollKey,
	type RollSettings,
} from '$lib/printer/rollGeometry';
import {
	AUTOMATIC_ZONE_START,
	TAG_NUMBER_MAX,
	assetIdNumber,
	formatAssetId,
} from '$lib/utils/assetId';
import sharedMessages from '$lib/utils/sharedMessages.json';
import { errorMessage } from '$lib/utils/errorMessage';
import { settingsLogger as log } from '$lib/utils/logger';

/** Why every print action is disabled until the Next tag number is set (the server's wording). */
export const PRINT_DISABLED_NOT_SET = sharedMessages.nextTagNumberNotSet;

/** Why every print action is hidden in a browser without Web Serial (or Web Bluetooth). */
export const PRINTING_NEEDS_CHROME =
	'Printing needs Chrome or Edge: this browser cannot reach the printer.';

const NOT_A_TAG_NUMBER = `Enter a tag number from ${formatAssetId(1)} to ${formatAssetId(TAG_NUMBER_MAX)}`;

/** How many tag numbers are left before 999-000, in words (the server says it the same way). */
export function numbersLeft(left: number): string {
	if (left <= 0) return 'No tag numbers are left before 999-000';
	return `Only ${left.toLocaleString('en-US')} tag ${left === 1 ? 'number is' : 'numbers are'} left before 999-000`;
}

export type PrinterWarningKind = 'ceiling' | 'running-low' | 'none-left' | 'not-set';

export interface PrinterWarning {
	kind: PrinterWarningKind;
	message: string;
}

/** How a change to the Next tag number ended. */
export type SetOutcome = 'saved' | 'needs-confirm' | 'refused';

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
		if (!this.state) {
			return this.loadError
				? `The printer settings didn't load: ${this.loadError}`
				: 'Loading the printer settings…';
		}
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

	/**
	 * The tag number the next print takes, typed ("002-001"): the Next tag number, or past
	 * Homebox's highest tag number when that is higher. Null while not loaded, unset, or none left.
	 */
	get nextTag(): string | null {
		const from = this.state?.reserve_from ?? null;
		return from !== null && !this.noneLeft ? formatAssetId(from) : null;
	}

	/** The next print would reach 999-000: no tag numbers are left. */
	get noneLeft(): boolean {
		const from = this.state?.reserve_from ?? null;
		return from !== null && from >= AUTOMATIC_ZONE_START;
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
		if (this.noneLeft) {
			warnings.push({ kind: 'none-left', message: `${numbersLeft(0)}.` });
		} else if (state.running_low && state.reserve_from !== null) {
			const left = AUTOMATIC_ZONE_START - state.reserve_from;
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
			this.loadError = errorMessage(error, 'the server did not answer');
		} finally {
			this.loading = false;
		}
	}

	/**
	 * The Next tag number as the server has it now (another device may have printed), which also
	 * updates what the screens show. Null while unset or when it cannot be read, and a scan then
	 * refuses nothing.
	 */
	async readNextTag(): Promise<number | null> {
		try {
			const state = await printer.get();
			this.state = state;
			this.loadError = null;
			return state.next_tag_number;
		} catch {
			return null;
		}
	}

	/** Set the Next tag number from what was typed: `001-281`, `1281` or `a1281`. */
	async setNextTagNumberFromText(text: string): Promise<SetOutcome> {
		const value = assetIdNumber(text);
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
		this.state = reservation.state;
		return reservation.numbers;
	}
}

/**
 * The roll settings form in Settings > Printer: what is typed in each field (a field not touched
 * shows the saved value), whether it is in range, and saving it for every device. One per visit.
 */
export class RollSettingsForm {
	/** What is typed, per field; a field not touched is not in here. */
	#edits = $state<Partial<Record<RollKey, string>>>({});
	readonly #settings: Pick<PrinterSettingsService, 'roll' | 'setRoll' | 'resetRoll'>;

	constructor(settings: Pick<PrinterSettingsService, 'roll' | 'setRoll' | 'resetRoll'>) {
		this.#settings = settings;
	}

	/** The field's text: what was typed, else the saved value. */
	text(key: RollKey): string {
		return this.#edits[key] ?? String(this.#settings.roll[key]);
	}

	edit(key: RollKey, text: string): void {
		this.#edits[key] = text;
	}

	/** Why the field's text is not a valid value; null when it is. */
	error(key: RollKey): string | null {
		return rollFieldError(key, this.text(key));
	}

	get valid(): boolean {
		return ROLL_KEYS.every((key) => this.error(key) === null);
	}

	/** Some field differs from the saved value. */
	get dirty(): boolean {
		return ROLL_KEYS.some((key) => this.text(key).trim() !== String(this.#settings.roll[key]));
	}

	/** The saved values are the defaults. */
	get savedAreDefaults(): boolean {
		return ROLL_KEYS.every((key) => this.#settings.roll[key] === DEFAULT_ROLL_SETTINGS[key]);
	}

	isDefault(key: RollKey): boolean {
		return this.text(key).trim() === String(DEFAULT_ROLL_SETTINGS[key]);
	}

	/** Type the field's default in (saved with the rest). */
	useDefault(key: RollKey): void {
		this.#edits[key] = String(DEFAULT_ROLL_SETTINGS[key]);
	}

	/** Save every field for every device; false (nothing saved) while a field is out of range. */
	async save(): Promise<boolean> {
		if (!this.valid) return false;
		const roll: RollSettings = {
			x_offset: Number(this.text('x_offset')),
			gap: Number(this.text('gap')),
			row_height: Number(this.text('row_height')),
			density: Number(this.text('density')),
			speed: Number(this.text('speed')),
		};
		return this.#saved(await this.#settings.setRoll(roll));
	}

	/** Save the defaults for every device. */
	async reset(): Promise<boolean> {
		return this.#saved(await this.#settings.resetRoll());
	}

	#saved(ok: boolean): boolean {
		if (ok) this.#edits = {};
		return ok;
	}
}

export const printerSettings = new PrinterSettingsService();
