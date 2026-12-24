import { describe, expect, it } from 'vitest';
import {
	dragCrop,
	drawCrop,
	fitCrop,
	fitStage,
	fullCrop,
	isWhole,
	outputPlan,
	savedFile,
	turnQuarter,
	NO_ROTATION,
	type CropRect,
	type Matrix,
	type Rotation,
	type Size,
} from './cropRotate';

const PHOTO = { width: 4000, height: 3000 };

/** Where the transform puts an image pixel. */
function apply([a, b, c, d, e, f]: Matrix, x: number, y: number): [number, number] {
	return [a * x + c * y + e, b * x + d * y + f];
}

/** Where an output pixel comes from in the photo (the transform run backwards). */
function source([a, b, c, d, e, f]: Matrix, u: number, v: number): [number, number] {
	const det = a * d - b * c;
	const x = u - e;
	const y = v - f;
	return [(d * x - c * y) / det, (a * y - b * x) / det];
}

/** Every corner of the saved copy shows the photo (half a pixel of rounding allowed). */
function insidePhoto(image: Size, rotation: Rotation, crop: CropRect): boolean {
	const { matrix } = outputPlan(image, rotation, crop);
	const corners: [number, number][] = [
		[0, 0],
		[crop.width, 0],
		[0, crop.height],
		[crop.width, crop.height],
	];
	return corners.every(([u, v]) => {
		const [x, y] = source(matrix, u, v);
		return x >= -0.5 && y >= -0.5 && x <= image.width + 0.5 && y <= image.height + 0.5;
	});
}

function close([x, y]: [number, number]): [number, number] {
	return [Math.round(x * 1000) / 1000 + 0, Math.round(y * 1000) / 1000 + 0];
}

describe('outputPlan', () => {
	it('returns the original size and no transform for a full-image crop with no rotation', () => {
		const plan = outputPlan(PHOTO, NO_ROTATION, fullCrop(PHOTO, NO_ROTATION));
		expect(plan.width).toBe(4000);
		expect(plan.height).toBe(3000);
		expect(plan.matrix).toEqual([1, 0, 0, 1, 0, 0]);
	});

	it("is the cropped part at full size, drawn from the crop's corner", () => {
		const plan = outputPlan(PHOTO, NO_ROTATION, { x: 1000, y: 500, width: 1200, height: 800 });
		expect(plan).toMatchObject({ width: 1200, height: 800 });
		expect(close(apply(plan.matrix, 1000, 500))).toEqual([0, 0]);
	});

	it('scales a copy larger than a phone canvas allows down to 16 megapixels', () => {
		const big = { width: 8000, height: 6000 };
		const plan = outputPlan(big, NO_ROTATION, fullCrop(big, NO_ROTATION));
		expect(plan.width * plan.height).toBeLessThanOrEqual(16_777_216);
		expect(plan.width).toBe(4729);
		expect(plan.height).toBe(3547);
		const [x, y] = apply(plan.matrix, 8000, 6000);
		expect(x).toBeCloseTo(4729, -1);
		expect(y).toBeCloseTo(3547, -1);
	});
});

describe('turnQuarter', () => {
	it('swaps width and height at each 90° step', () => {
		const start = { rotation: NO_ROTATION, crop: fullCrop(PHOTO, NO_ROTATION) };
		const once = turnQuarter(PHOTO, start, 1);
		expect(outputPlan(PHOTO, once.rotation, once.crop)).toMatchObject({
			width: 3000,
			height: 4000,
		});
		const twice = turnQuarter(PHOTO, once, 1);
		expect(outputPlan(PHOTO, twice.rotation, twice.crop)).toMatchObject({
			width: 4000,
			height: 3000,
		});
		const back = turnQuarter(PHOTO, start, -1);
		expect(outputPlan(PHOTO, back.rotation, back.crop)).toMatchObject({
			width: 3000,
			height: 4000,
		});
	});

	it("turns clockwise: the photo's top-left corner ends up top right", () => {
		const once = turnQuarter(
			PHOTO,
			{ rotation: NO_ROTATION, crop: fullCrop(PHOTO, NO_ROTATION) },
			1
		);
		const { matrix } = outputPlan(PHOTO, once.rotation, once.crop);
		expect(close(apply(matrix, 0, 0))).toEqual([3000, 0]);
		expect(close(apply(matrix, 4000, 3000))).toEqual([0, 4000]);
	});

	it('turns the crop with the photo', () => {
		const image = { width: 400, height: 300 };
		const topLeft = { x: 0, y: 0, width: 100, height: 50 };
		const cw = turnQuarter(image, { rotation: NO_ROTATION, crop: topLeft }, 1);
		expect(cw.crop).toEqual({ x: 250, y: 0, width: 50, height: 100 });
		const ccw = turnQuarter(image, { rotation: NO_ROTATION, crop: topLeft }, -1);
		expect(ccw.crop).toEqual({ x: 0, y: 300, width: 50, height: 100 });
		let state = { rotation: NO_ROTATION, crop: topLeft };
		for (let i = 0; i < 4; i++) state = turnQuarter(image, state, 1);
		expect(state).toEqual({ rotation: NO_ROTATION, crop: topLeft });
	});
});

describe('fitCrop (straighten)', () => {
	it('shrinks a full crop of a square photo at 45° to the square inside it', () => {
		const square = { width: 100, height: 100 };
		const fitted = fitCrop(
			square,
			{ quarterTurns: 0, straighten: 45 },
			fullCrop(square, NO_ROTATION)
		);
		expect(fitted.width).toBeCloseTo(70.71, 1);
		expect(fitted.height).toBeCloseTo(70.71, 1);
		expect(fitted.x).toBeCloseTo(14.64, 1);
		expect(fitted.y).toBeCloseTo(14.64, 1);
	});

	it("keeps the crop's shape and shrinks it only as far as needed", () => {
		const rotation = { quarterTurns: 0, straighten: 10 };
		const fitted = fitCrop(PHOTO, rotation, fullCrop(PHOTO, NO_ROTATION));
		// Worked by hand: the 3000px side limits it, 3000 / (4000 sin 10° + 3000 cos 10°) = 0.8221.
		expect(fitted.width).toBeCloseTo(3288.5, 0);
		expect(fitted.width / fitted.height).toBeCloseTo(4 / 3, 5);
		expect(insidePhoto(PHOTO, rotation, fitted)).toBe(true);
	});

	it('keeps every corner of the crop inside the photo, also off centre and after a quarter turn', () => {
		for (const quarterTurns of [0, 1, 2, 3]) {
			for (const straighten of [-45, -30, -7.5, 3, 20, 45]) {
				const rotation = { quarterTurns, straighten };
				for (const crop of [
					fullCrop(PHOTO, rotation),
					{ x: 0, y: 0, width: 1000, height: 800 },
					{ x: 2500, y: 1900, width: 400, height: 1000 },
				]) {
					const fitted = fitCrop(PHOTO, rotation, crop);
					expect(insidePhoto(PHOTO, rotation, fitted)).toBe(true);
					expect(fitted.width).toBeGreaterThan(0);
					expect(fitted.height).toBeGreaterThan(0);
				}
			}
		}
	});

	it('leaves a crop that already fits as it is', () => {
		const crop = { x: 1500, y: 1000, width: 1000, height: 1000 };
		expect(fitCrop(PHOTO, { quarterTurns: 0, straighten: 5 }, crop)).toEqual(crop);
	});
});

describe('dragCrop', () => {
	const middle = { x: 1000, y: 1000, width: 1000, height: 1000 };

	it('moves the dragged corner and keeps the opposite one', () => {
		expect(dragCrop(PHOTO, NO_ROTATION, middle, 'se', 200, 100)).toEqual({
			x: 1000,
			y: 1000,
			width: 1200,
			height: 1100,
		});
		expect(dragCrop(PHOTO, NO_ROTATION, middle, 'nw', -200, 100)).toEqual({
			x: 800,
			y: 1100,
			width: 1200,
			height: 900,
		});
	});

	it('moves only its own side for an edge', () => {
		expect(dragCrop(PHOTO, NO_ROTATION, middle, 'e', 300, 999)).toEqual({
			x: 1000,
			y: 1000,
			width: 1300,
			height: 1000,
		});
		expect(dragCrop(PHOTO, NO_ROTATION, middle, 'n', 999, -400)).toEqual({
			x: 1000,
			y: 600,
			width: 1000,
			height: 1400,
		});
	});

	it('stops a side at the edge of the photo and lets the other axis go on', () => {
		const dragged = dragCrop(PHOTO, NO_ROTATION, middle, 'se', 9000, 500);
		expect(dragged.x + dragged.width).toBeCloseTo(4000, 1);
		expect(dragged.height).toBeCloseTo(1500, 1);
	});

	it('never lets a side cross the opposite one', () => {
		const dragged = dragCrop(PHOTO, NO_ROTATION, middle, 'w', 5000, 0, 50);
		expect(dragged.width).toBe(50);
		expect(dragged.x + dragged.width).toBe(2000);
	});

	it('moves the whole crop, keeping its size, as far as the photo goes', () => {
		expect(dragCrop(PHOTO, NO_ROTATION, middle, 'move', 100, -50)).toEqual({
			x: 1100,
			y: 950,
			width: 1000,
			height: 1000,
		});
		const pushed = dragCrop(PHOTO, NO_ROTATION, middle, 'move', -5000, 0);
		expect(pushed.x).toBeCloseTo(0, 1);
		expect(pushed.width).toBe(1000);
	});

	it('keeps the crop inside a straightened photo', () => {
		const rotation = { quarterTurns: 1, straighten: 15 };
		const start = fitCrop(PHOTO, rotation, fullCrop(PHOTO, rotation));
		for (const handle of ['nw', 'ne', 'sw', 'se', 'n', 's', 'e', 'w', 'move'] as const) {
			const dragged = dragCrop(PHOTO, rotation, start, handle, 3000, -3000);
			expect(insidePhoto(PHOTO, rotation, dragged)).toBe(true);
		}
	});
});

describe('drawCrop', () => {
	it('is the rectangle between the two points, whichever way it is drawn', () => {
		const crop = { x: 500, y: 700, width: 1000, height: 600 };
		const a = { x: 500, y: 700 };
		const b = { x: 1500, y: 1300 };
		expect(drawCrop(PHOTO, NO_ROTATION, a, b)).toEqual(crop);
		expect(drawCrop(PHOTO, NO_ROTATION, b, a)).toEqual(crop);
	});

	it('stops at the edge of the photo', () => {
		expect(drawCrop(PHOTO, NO_ROTATION, { x: 3000, y: 2000 }, { x: 9000, y: 9000 })).toEqual({
			x: 3000,
			y: 2000,
			width: 1000,
			height: 1000,
		});
	});

	it('is never smaller than the smallest crop, also in a corner', () => {
		expect(drawCrop(PHOTO, NO_ROTATION, { x: 3990, y: 10 }, { x: 3999, y: 5 }, 200)).toEqual({
			x: 3800,
			y: 0,
			width: 200,
			height: 200,
		});
	});

	it('stays inside a straightened photo', () => {
		const rotation = { quarterTurns: 1, straighten: 15 };
		const crop = drawCrop(PHOTO, rotation, { x: 0, y: 0 }, { x: 9000, y: 9000 });
		expect(insidePhoto(PHOTO, rotation, crop)).toBe(true);
	});
});

describe('isWhole', () => {
	it('is true of the whole photo, turned or not, and false of a part', () => {
		const turned = turnQuarter(
			PHOTO,
			{ rotation: NO_ROTATION, crop: fullCrop(PHOTO, NO_ROTATION) },
			1
		);
		expect(isWhole(PHOTO, turned.rotation, turned.crop)).toBe(true);
		expect(isWhole(PHOTO, NO_ROTATION, { x: 0, y: 0, width: 3000, height: 3000 })).toBe(false);
	});
});

describe('savedFile', () => {
	it('keeps the name and type of a JPEG, PNG or WebP', () => {
		expect(savedFile('IMG_1.jpg', 'image/jpeg')).toEqual({ name: 'IMG_1.jpg', type: 'image/jpeg' });
		expect(savedFile('shot.png', 'image/png')).toEqual({ name: 'shot.png', type: 'image/png' });
		expect(savedFile('a.webp', 'image/webp')).toEqual({ name: 'a.webp', type: 'image/webp' });
	});

	it('saves anything else as a JPEG, renamed to match', () => {
		expect(savedFile('IMG_0042.HEIC', 'image/heic')).toEqual({
			name: 'IMG_0042.jpg',
			type: 'image/jpeg',
		});
		expect(savedFile('photo', '')).toEqual({ name: 'photo.jpg', type: 'image/jpeg' });
	});
});

describe('fitStage', () => {
	it('shows the whole frame as large as the stage allows, centred', () => {
		expect(fitStage({ width: 4000, height: 3000 }, { width: 390, height: 500 })).toEqual({
			scale: 0.0975,
			left: 0,
			top: 103.75,
		});
		expect(fitStage({ width: 3000, height: 4000 }, { width: 800, height: 400 })).toEqual({
			scale: 0.1,
			left: 250,
			top: 0,
		});
	});
});
