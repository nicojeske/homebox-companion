import { datamatrix, type DrawingContext } from 'bwip-js/generic';
import { Bitmap } from './bitmap';

/**
 * Encode `text` as an ECC200 square Data Matrix with every module `dotsPerModule` dots wide.
 * Only bwip-js's Data Matrix encoder is imported, so the bundle carries no other symbology.
 *
 * bwip-js draws the black regions as orthogonal polygons (a module is 2 units at
 * scale 1); this drawing context maps them to integer dots and fills them (even-odd) into a
 * Bitmap, so no canvas or anti-aliasing is involved.
 */
export function renderDataMatrix(text: string, dotsPerModule: number): Bitmap {
	const polygons: Array<Array<[number, number]>> = [];
	let units = 0;
	const drawing: DrawingContext<void> = {
		scale: () => null,
		measure: () => ({ width: 0, ascent: 0, descent: 0 }),
		init: (width) => {
			units = width;
		},
		line: () => {},
		hexagon: () => {},
		ellipse: () => {},
		text: () => {},
		polygon: (points) => {
			polygons.push(points);
		},
		fill: () => {},
		end: () => {},
	};
	datamatrix({ bcid: 'datamatrix', text, scale: 1, padding: 0 }, drawing);

	const toDots = (unit: number) => (unit * dotsPerModule) / UNITS_PER_MODULE;
	const size = toDots(units);
	const bitmap = new Bitmap(size, size);
	fillEvenOdd(
		bitmap,
		polygons.map((polygon) => polygon.map(([x, y]) => [toDots(x), toDots(y)]))
	);
	return bitmap;
}

/** bwip-js draws a Data Matrix module as 2 units at scale 1. */
const UNITS_PER_MODULE = 2;

/** Number of modules per side of the symbol for `text`. */
export function dataMatrixModules(text: string): number {
	return renderDataMatrix(text, 1).width;
}

/**
 * Even-odd fill of orthogonal polygons whose corners sit on integer dots. All polygons count
 * together, so an inner outline (a white island inside black) stays white.
 */
function fillEvenOdd(bitmap: Bitmap, polygons: Array<Array<[number, number]>>): void {
	for (let y = 0; y < bitmap.height; y++) {
		const crossings: number[] = [];
		for (const points of polygons) {
			for (let i = 0; i < points.length; i++) {
				const [x0, y0] = points[i];
				const [x1, y1] = points[(i + 1) % points.length];
				if (x0 === x1 && Math.min(y0, y1) <= y && y < Math.max(y0, y1)) crossings.push(x0);
			}
		}
		crossings.sort((a, b) => a - b);
		for (let i = 0; i + 1 < crossings.length; i += 2) {
			bitmap.fillRect(crossings[i], y, crossings[i + 1] - crossings[i], 1);
		}
	}
}
