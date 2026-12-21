import { Bitmap } from './bitmap';
import { renderDataMatrix } from './dataMatrix';
import {
	DEFAULT_ROLL,
	DOTS_PER_MODULE,
	HEAD_DOTS,
	LABEL_MARGIN,
	LABEL_WIDTH,
	labelX,
	type RollGeometry,
} from './rollGeometry';
import { compactForm, printedLines, SAMPLE_TAG } from './tagNumber';
import { createCanvasRasterizer, type TextRasterizer } from './textRaster';

/**
 * Label renderer: two tag numbers (or the sample) and the roll geometry in, one printable row
 * bitmap out. It knows nothing about printers or transports; the driver only receives
 * `row.pack()`.
 *
 * Each label, left to right: the Data Matrix (5 dots per module, compact form), then the
 * number on two lines with the bottom line underlined so the tag shows which way is up.
 */

/** Font size (dots) of the number; 3 mono digits are 66 dots wide, inside the text column. */
const NUMBER_FONT_PX = 37;
/** Space between the two number lines, and between the bottom line and its underline. */
const LINE_GAP = 6;
const UNDERLINE_GAP = 3;
const UNDERLINE_THICKNESS = 3;
/** Widest symbol (12x12 modules) fixes where the text column starts, so numbers stay aligned. */
const SYMBOL_COLUMN = 12 * DOTS_PER_MODULE;
const SYMBOL_TEXT_GAP = 8;

export interface TagRowInput {
	/** Numeric tag values (001-281 is 1281). Use SAMPLE_TAG for the 000-000 test tag. */
	left: number;
	right: number;
	roll?: RollGeometry;
}

/** Draw one tag (symbol and number) into the label area whose left edge is `x0`. */
function drawTag(row: Bitmap, x0: number, value: number, rasterize: TextRasterizer): void {
	const symbol = renderDataMatrix(compactForm(value), DOTS_PER_MODULE);
	row.blit(symbol, x0 + LABEL_MARGIN, Math.round((row.height - symbol.height) / 2));

	const [upper, lower] = printedLines(value);
	const top = rasterize(upper, NUMBER_FONT_PX);
	const bottom = rasterize(lower, NUMBER_FONT_PX);
	const blockHeight = top.height + LINE_GAP + bottom.height + UNDERLINE_GAP + UNDERLINE_THICKNESS;
	const columnX = x0 + LABEL_MARGIN + SYMBOL_COLUMN + SYMBOL_TEXT_GAP;
	const columnWidth = LABEL_WIDTH - LABEL_MARGIN - (columnX - x0);
	const textX = columnX + Math.round((columnWidth - top.width) / 2);
	const textY = Math.round((row.height - blockHeight) / 2);
	row.blit(top, textX, textY);
	row.blit(bottom, textX, textY + top.height + LINE_GAP);
	row.fillRect(
		textX,
		textY + top.height + LINE_GAP + bottom.height + UNDERLINE_GAP,
		bottom.width,
		UNDERLINE_THICKNESS
	);
}

/** Same as renderTagRow with the text rasterizer supplied (tests pass a stub). */
export function composeTagRow(input: TagRowInput, rasterize: TextRasterizer): Bitmap {
	const roll = input.roll ?? DEFAULT_ROLL;
	const row = new Bitmap(HEAD_DOTS, roll.height);
	drawTag(row, labelX(roll, 0), input.left, rasterize);
	drawTag(row, labelX(roll, 1), input.right, rasterize);
	return row;
}

/** The row for two tag numbers, drawn with the bundled font. 384 dots wide. */
export async function renderTagRow(input: TagRowInput): Promise<Bitmap> {
	return composeTagRow(input, await createCanvasRasterizer());
}

/** Two-dot frame around each label area, to check offset, gap and row height by eye. */
export function drawLabelFrames(row: Bitmap, roll: RollGeometry): void {
	for (const column of [0, 1] as const) {
		const x = labelX(roll, column);
		row.fillRect(x, 0, LABEL_WIDTH, 2);
		row.fillRect(x, roll.height - 2, LABEL_WIDTH, 2);
		row.fillRect(x, 0, 2, roll.height);
		row.fillRect(x + LABEL_WIDTH - 2, 0, 2, roll.height);
	}
}

export function composeTestRow(roll: RollGeometry, rasterize: TextRasterizer): Bitmap {
	const row = composeTagRow({ left: SAMPLE_TAG, right: SAMPLE_TAG, roll }, rasterize);
	drawLabelFrames(row, roll);
	return row;
}

/** The Test print row: label frames plus the 000-000 sample tag in the real layout. */
export async function renderTestRow(roll: RollGeometry = DEFAULT_ROLL): Promise<Bitmap> {
	return composeTestRow(roll, await createCanvasRasterizer());
}

/** A ruler tick every this many dots, longer every MEDIUM and LONG ticks, numbered every LONG. */
const RULER_TICK_EVERY = 10;
const RULER_MEDIUM_EVERY = 50;
const RULER_LONG_EVERY = 100;
const RULER_TICK_LENGTH = { short: 12, medium: 24, long: 36 };
const RULER_BASELINE = 2;
const RULER_NUMBER_FONT_PX = 20;
const RULER_NUMBER_GAP = 4;

/**
 * The Ruler print row: a dot ruler across the whole 384-dot head and no tag. Ticks every 10
 * dots, longer every 50, and the dot position written every 100 (so 100, 200, 300), hanging
 * from a baseline at the top. Print it on the roll, read off where a label's left edge falls
 * and put that number into the x-offset.
 */
export function composeRulerRow(roll: RollGeometry, rasterize: TextRasterizer): Bitmap {
	const row = new Bitmap(HEAD_DOTS, roll.height);
	row.fillRect(0, 0, HEAD_DOTS, RULER_BASELINE);
	for (let x = 0; x < HEAD_DOTS; x += RULER_TICK_EVERY) {
		const length =
			x % RULER_LONG_EVERY === 0
				? RULER_TICK_LENGTH.long
				: x % RULER_MEDIUM_EVERY === 0
					? RULER_TICK_LENGTH.medium
					: RULER_TICK_LENGTH.short;
		row.fillRect(x, 0, 2, length);
	}
	row.fillRect(HEAD_DOTS - 2, 0, 2, RULER_TICK_LENGTH.long);
	for (let x = RULER_LONG_EVERY; x < HEAD_DOTS; x += RULER_LONG_EVERY) {
		const label = rasterize(String(x), RULER_NUMBER_FONT_PX);
		row.blit(label, x - Math.round(label.width / 2), RULER_TICK_LENGTH.long + RULER_NUMBER_GAP);
	}
	return row;
}

/** The Ruler print row, drawn with the bundled font. Never carries a tag number. */
export async function renderRulerRow(roll: RollGeometry = DEFAULT_ROLL): Promise<Bitmap> {
	return composeRulerRow(roll, await createCanvasRasterizer());
}
