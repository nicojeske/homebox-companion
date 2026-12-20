import rollDefaults from './rollDefaults.json';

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

/**
 * The defaults, from `rollDefaults.json`: the server's `RollSettings` defaults are checked
 * against the same file (`tests/test_printer_settings.py`), so the two cannot drift.
 */
export const DEFAULT_ROLL_SETTINGS: RollSettings = { ...rollDefaults };

/** The renderer's geometry for a set of roll settings. */
export function rollGeometry(settings: RollSettings): RollGeometry {
	return { offset: settings.x_offset, gap: settings.gap, height: settings.row_height };
}

export const DEFAULT_ROLL: RollGeometry = rollGeometry(DEFAULT_ROLL_SETTINGS);

/** Left edge of label 0 or 1 on the head. */
export function labelX(roll: RollGeometry, column: 0 | 1): number {
	return roll.offset + column * (LABEL_WIDTH + roll.gap);
}

export type RollKey = keyof RollSettings;

/** What each roll setting is called and how far it may go (the server's `RollSettings` ranges). */
export const ROLL_FIELDS: Record<
	RollKey,
	{ label: string; unit: string; min: number; max: number }
> = {
	x_offset: { label: 'X-offset', unit: 'dots', min: 0, max: HEAD_DOTS - 1 },
	gap: { label: 'Gap', unit: 'dots', min: 0, max: HEAD_DOTS - 1 },
	row_height: { label: 'Row height', unit: 'dots', min: 30, max: 300 },
	density: { label: 'Density', unit: 'of 15', min: 1, max: 15 },
	speed: { label: 'Speed', unit: 'of 5', min: 1, max: 5 },
};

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
