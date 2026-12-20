import rollSettings from './rollSettings.json';

/** Print head width: 384 dots = 48 bytes (M110 at 203 dpi). */
export const HEAD_DOTS = 384;

/** One label's area on the roll: 20 x 10 mm minus the gap rows, in dots. */
export const LABEL_WIDTH = 160;
export const LABEL_MARGIN = 12;
export const DOTS_PER_MODULE = 5;

/** Where the two labels sit on the head. Shared by every device. */
export interface RollGeometry {
	/** Dots from the head's left edge to the left label's left edge. */
	offset: number;
	/** Dots between the two labels. */
	gap: number;
	/** Dots (rows) per label row. */
	height: number;
}

/**
 * The shared roll settings, as the server stores them (`printer.roll` in settings.yaml) and
 * `/api/printer` returns them. Read the live values from `printerSettings.roll`
 * (`$lib/workflows/printerSettings.svelte`); these are only the defaults.
 */
export interface RollSettings {
	/** Dots from the head's left edge to the left label. */
	x_offset: number;
	/** Dots between the two labels. */
	gap: number;
	/** Dot rows per printed row. */
	row_height: number;
	/** Print density, 1 to 15. */
	density: number;
	/** Print speed. */
	speed: number;
}

export type RollKey = keyof RollSettings;

/**
 * Each roll setting's default and range, from `rollSettings.json`: the server's `RollSettings`
 * defaults and ranges are checked against the same file (`tests/test_printer_settings.py`), so
 * the two cannot drift.
 */
const ROLL_SPEC: Record<RollKey, { default: number; min: number; max: number }> = rollSettings;

export const DEFAULT_ROLL_SETTINGS: RollSettings = {
	x_offset: ROLL_SPEC.x_offset.default,
	gap: ROLL_SPEC.gap.default,
	row_height: ROLL_SPEC.row_height.default,
	density: ROLL_SPEC.density.default,
	speed: ROLL_SPEC.speed.default,
};

/** The renderer's geometry for a set of roll settings. */
export function rollGeometry(settings: RollSettings): RollGeometry {
	return { offset: settings.x_offset, gap: settings.gap, height: settings.row_height };
}

export const DEFAULT_ROLL: RollGeometry = rollGeometry(DEFAULT_ROLL_SETTINGS);

/** Left edge of label 0 or 1 on the head. */
export function labelX(roll: RollGeometry, column: 0 | 1): number {
	return roll.offset + column * (LABEL_WIDTH + roll.gap);
}

/** What each roll setting is called, and how far it may go (the shared ranges). */
export const ROLL_FIELDS: Record<
	RollKey,
	{ label: string; unit: string; min: number; max: number }
> = {
	x_offset: { label: 'X-offset', unit: 'dots', ...range('x_offset') },
	gap: { label: 'Gap', unit: 'dots', ...range('gap') },
	row_height: { label: 'Row height', unit: 'dots', ...range('row_height') },
	density: { label: 'Density', unit: 'of 15', ...range('density') },
	speed: { label: 'Speed', unit: 'of 5', ...range('speed') },
};

function range(key: RollKey): { min: number; max: number } {
	return { min: ROLL_SPEC[key].min, max: ROLL_SPEC[key].max };
}

export const ROLL_KEYS = Object.keys(ROLL_FIELDS) as RollKey[];

/** Why `text` is not a valid value for a roll setting; null when it is. */
export function rollFieldError(key: RollKey, text: string): string | null {
	const { label, min, max } = ROLL_FIELDS[key];
	const trimmed = text.trim();
	const value = Number(trimmed);
	if (trimmed === '' || !Number.isInteger(value) || value < min || value > max) {
		return `${label}: a whole number from ${min} to ${max}`;
	}
	return null;
}
