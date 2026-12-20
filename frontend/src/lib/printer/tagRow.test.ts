import { describe, expect, it } from 'vitest';
import { Bitmap } from './bitmap';
import { renderDataMatrix } from './dataMatrix';
import { DEFAULT_ROLL, HEAD_DOTS, labelX } from './rollGeometry';
import { composeRulerRow, composeTagRow, composeTestRow } from './tagRow';
import { SAMPLE_TAG } from './tagNumber';
import type { TextRasterizer } from './textRaster';

/** Solid 20-dot-wide, 27-dot-tall cells: stands in for the canvas, which node does not have. */
const stubText: TextRasterizer = (text) => {
	const cell = new Bitmap(text.length * 22, 27);
	cell.fillRect(0, 0, cell.width, cell.height);
	return cell;
};

describe('Bitmap', () => {
	it('packs MSB first, rows top to bottom', () => {
		const bitmap = new Bitmap(10, 2);
		bitmap.set(0, 0);
		bitmap.set(9, 1);
		expect([...bitmap.pack()]).toEqual([0x80, 0x00, 0x00, 0x40]);
	});
});

describe('tag row', () => {
	it('is 384 dots wide, 48 bytes per row, 75 rows high by default', () => {
		const row = composeTagRow({ left: 1281, right: SAMPLE_TAG }, stubText);
		expect(row.width).toBe(HEAD_DOTS);
		expect(row.rowBytes).toBe(48);
		expect(row.height).toBe(75);
		expect(row.pack().length).toBe(48 * 75);
	});

	it('takes row height from the roll', () => {
		const row = composeTagRow(
			{ left: 1, right: 2, roll: { offset: 24, gap: 16, height: 80 } },
			stubText
		);
		expect(row.height).toBe(80);
	});

	it('places each Data Matrix at its label x plus the margin, vertically centred', () => {
		const roll = { offset: 24, gap: 16, height: 75 };
		const row = composeTagRow({ left: 1281, right: 10_000, roll }, stubText);
		const small = renderDataMatrix('a1281', 5);
		const large = renderDataMatrix('a10000', 5);
		expect(small.width).toBe(50);
		expect(large.width).toBe(60);
		for (const [bitmap, column, y] of [
			[small, 0, 13],
			[large, 1, 8],
		] as const) {
			const x = labelX(roll, column) + 12;
			for (let j = 0; j < bitmap.height; j++) {
				for (let i = 0; i < bitmap.width; i++) {
					expect(row.get(x + i, y + j)).toBe(bitmap.get(i, j));
				}
			}
		}
	});

	it('underlines only the bottom line', () => {
		const roll = { offset: 24, gap: 16, height: 75 };
		const row = composeTagRow({ left: 0, right: 0, roll }, stubText);
		// Stub cells are solid, so text rows are solid; the gap above the underline is not.
		const column = labelX(roll, 0) + 12 + 60 + 8 + 40; // inside the text column
		const ys = [...Array(75).keys()].filter((y) => row.get(column, y));
		const blockStart = ys[0];
		// 27 top + 6 gap + 27 bottom + 3 gap + 3 underline
		expect(ys.length).toBe(27 + 27 + 3);
		expect(ys[ys.length - 1] - blockStart + 1).toBe(27 + 6 + 27 + 3 + 3);
	});

	it('clips a label that runs past the head with the default roll', () => {
		const row = composeTagRow({ left: 1, right: 2 }, stubText);
		expect(row.width).toBe(384);
	});

	it('draws the sample tag and label frames in the test row', () => {
		const row = composeTestRow(DEFAULT_ROLL, stubText);
		const x0 = labelX(DEFAULT_ROLL, 0);
		expect(row.get(x0, 30)).toBe(1); // left edge of frame
		expect(row.get(x0 + 1, 30)).toBe(1);
		expect(row.get(x0 + 2, 30)).toBe(0);
		expect(row.get(x0 + 80, 0)).toBe(1); // top edge
		const sample = renderDataMatrix('a0', 5);
		expect(row.get(x0 + 12, 13)).toBe(sample.get(0, 0));
	});
});

describe('ruler row', () => {
	const roll = { offset: 58, gap: 16, height: 75 };
	const row = composeRulerRow(roll, stubText);

	it('spans the whole 384-dot head at the roll row height', () => {
		expect(row.width).toBe(HEAD_DOTS);
		expect(row.height).toBe(75);
		expect(row.pack().length).toBe(48 * 75);
	});

	it('draws a baseline across every dot of the head', () => {
		for (let x = 0; x < HEAD_DOTS; x++) expect(row.get(x, 0)).toBe(1);
	});

	it('ticks every 10 dots, longer every 50 and 100, from edge to edge', () => {
		const tickHeight = (x: number) => {
			let h = 0;
			while (row.get(x, h)) h++;
			return h;
		};
		expect(tickHeight(0)).toBe(36);
		expect(tickHeight(10)).toBe(12);
		expect(tickHeight(50)).toBe(24);
		expect(tickHeight(100)).toBe(36);
		expect(tickHeight(HEAD_DOTS - 1)).toBe(36);
		expect(row.get(5, 6)).toBe(0);
	});

	it('does not depend on the x-offset and carries no tag', () => {
		expect(composeRulerRow({ ...roll, offset: 10 }, stubText).pack()).toEqual(row.pack());
	});
});
