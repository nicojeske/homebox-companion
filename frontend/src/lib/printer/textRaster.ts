import { Bitmap } from './bitmap';
import { TAG_FONT_FAMILY, loadTagFont } from './tagFont';

/**
 * Turns a short string into a 1-bit cell at an integer font size. The cell is as wide as the
 * text's advance and as tall as the digit height (baseline at the bottom), so lines of equal
 * length come out the same size whatever the digits are.
 */
export type TextRasterizer = (text: string, fontPx: number) => Bitmap;

/** Canvas rasterizer using the bundled font; thresholds to 1 bit at half intensity. */
export async function createCanvasRasterizer(): Promise<TextRasterizer> {
	await loadTagFont();
	const canvas = document.createElement('canvas');
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) throw new Error('Canvas is not available');
	return (text, fontPx) => {
		const font = `700 ${fontPx}px "${TAG_FONT_FAMILY}"`;
		ctx.font = font;
		const width = Math.ceil(ctx.measureText(text).width);
		const height = Math.ceil(ctx.measureText('0').actualBoundingBoxAscent);
		canvas.width = width;
		canvas.height = height;
		ctx.font = font; // resizing a canvas resets its context state
		ctx.fillStyle = '#fff';
		ctx.fillRect(0, 0, width, height);
		ctx.fillStyle = '#000';
		ctx.textBaseline = 'alphabetic';
		ctx.fillText(text, 0, height);
		const pixels = ctx.getImageData(0, 0, width, height).data;
		const cell = new Bitmap(width, height);
		for (let i = 0; i < width * height; i++) {
			if (pixels[i * 4] < 0x80) cell.dots[i] = 1;
		}
		return cell;
	};
}
