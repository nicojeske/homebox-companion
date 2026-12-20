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

export const DEFAULT_ROLL: RollGeometry = { offset: 58, gap: 16, height: 75 };

/** Left edge of label 0 or 1 on the head. */
export function labelX(roll: RollGeometry, column: 0 | 1): number {
	return roll.offset + column * (LABEL_WIDTH + roll.gap);
}
