/**
 * The maths of Crop & rotate (spec #183, ticket #184): where the crop sits, how the photo turns,
 * and what the saved copy is drawn from. Pure, so the editor (`CropRotateEditor.svelte`) only
 * draws and listens.
 *
 * Two spaces:
 * - **image space**: the photo's own pixels, origin top left, `image.width` by `image.height`.
 * - **the frame**: the photo turned by its quarter turns (so 90° swaps width and height), origin
 *   top left. The straighten angle turns the photo further about the frame's centre without
 *   changing the frame. The crop rectangle lives in the frame, in image pixels (turning keeps
 *   the scale), and must stay inside the turned photo: no empty corners in the saved copy.
 */

export interface Size {
	width: number;
	height: number;
}

/** A crop rectangle in the frame, in image pixels. */
export interface CropRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface Rotation {
	/** Clockwise quarter turns, 0 to 3. */
	quarterTurns: number;
	/** The fine straighten angle in degrees, clockwise, within ±`MAX_STRAIGHTEN`. */
	straighten: number;
}

/** A canvas transform `[a, b, c, d, e, f]`, as `setTransform` takes it. */
export type Matrix = [number, number, number, number, number, number];

export const NO_ROTATION: Rotation = { quarterTurns: 0, straighten: 0 };

/** The frame: the photo's size after its quarter turns. */
export function frameSize(image: Size, rotation: Rotation): Size {
	return rotation.quarterTurns % 2 === 0
		? { width: image.width, height: image.height }
		: { width: image.height, height: image.width };
}

/** The crop that keeps the whole photo. */
export function fullCrop(image: Size, rotation: Rotation): CropRect {
	return { x: 0, y: 0, ...frameSize(image, rotation) };
}

/** cos and sin of the whole turn, exact at the quarter turns. */
function turn(rotation: Rotation): { cos: number; sin: number } {
	const radians = ((rotation.quarterTurns * 90 + rotation.straighten) * Math.PI) / 180;
	const snap = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v);
	return { cos: snap(Math.cos(radians)), sin: snap(Math.sin(radians)) };
}

/**
 * The transform that draws the photo (at 0,0, its own size) so the frame point at `origin` lands
 * on the canvas origin, `scale` canvas pixels to an image pixel.
 */
export function drawMatrix(
	image: Size,
	rotation: Rotation,
	origin: { x: number; y: number },
	scale = 1
): Matrix {
	const frame = frameSize(image, rotation);
	const { cos, sin } = turn(rotation);
	// image point p → turn (p - image centre) → + frame centre → - origin → × scale
	const e = -cos * (image.width / 2) + sin * (image.height / 2) + frame.width / 2 - origin.x;
	const f = -sin * (image.width / 2) - cos * (image.height / 2) + frame.height / 2 - origin.y;
	const matrix = [cos, sin, -sin, cos, e, f].map((v) => v * scale + 0); // + 0: no -0
	return matrix as Matrix;
}

/** The saved copy: its size and the transform that draws the photo onto it. */
export interface OutputPlan {
	width: number;
	height: number;
	matrix: Matrix;
}

/** The most pixels the saved copy has: iOS Safari draws no canvas larger than this. */
export const MAX_OUTPUT_PIXELS = 16_777_216;

/**
 * The saved copy: the crop at the photo's own resolution, scaled down only when it would be
 * larger than `MAX_OUTPUT_PIXELS` (the server compresses uploads to its own size anyway).
 */
export function outputPlan(image: Size, rotation: Rotation, crop: CropRect): OutputPlan {
	const pixels = crop.width * crop.height;
	if (pixels <= MAX_OUTPUT_PIXELS) {
		return {
			width: Math.max(1, Math.round(crop.width)),
			height: Math.max(1, Math.round(crop.height)),
			matrix: drawMatrix(image, rotation, crop),
		};
	}
	const scale = Math.sqrt(MAX_OUTPUT_PIXELS / pixels);
	return {
		width: Math.max(1, Math.floor(crop.width * scale)),
		height: Math.max(1, Math.floor(crop.height * scale)),
		matrix: drawMatrix(image, rotation, crop, scale),
	};
}

/** JPEG quality of the saved copy, the one the HEIC conversion of the scan camera uses. */
export const JPEG_QUALITY = 0.92;

const KEPT_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * The saved copy's file name and type: a JPEG, PNG or WebP keeps both; anything else (a HEIC
 * Safari can draw, a GIF) is saved as a JPEG with the extension to match.
 */
export function savedFile(name: string, type: string): { name: string; type: string } {
	if (KEPT_TYPES.includes(type)) return { name, type };
	const base = name.replace(/\.[^./]*$/, '');
	return { name: `${base}.jpg`, type: 'image/jpeg' };
}

/** What the editor holds: the turn and the crop. */
export interface EditState {
	rotation: Rotation;
	crop: CropRect;
}

/**
 * Rotate: one quarter turn, clockwise (1) or anticlockwise (-1). The crop turns with the photo,
 * so it keeps the same part of it; the straighten angle stays.
 */
export function turnQuarter(image: Size, state: EditState, direction: 1 | -1): EditState {
	const frame = frameSize(image, state.rotation);
	const { x, y, width, height } = state.crop;
	const crop =
		direction === 1
			? { x: frame.height - (y + height), y: x, width: height, height: width }
			: { x: y, y: frame.width - (x + width), width: height, height: width };
	const quarterTurns = (((state.rotation.quarterTurns + direction) % 4) + 4) % 4;
	return { rotation: { ...state.rotation, quarterTurns }, crop };
}

const CORNERS: [number, number][] = [
	[-1, -1],
	[1, -1],
	[-1, 1],
	[1, 1],
];

/** A frame point, measured from the frame's centre, in the photo's own axes from its centre. */
function toImageAxes(rotation: Rotation, px: number, py: number): [number, number] {
	const { cos, sin } = turn(rotation);
	return [cos * px + sin * py, -sin * px + cos * py];
}

/** How far `value + k * step` may go before it leaves ±`half`, as the largest k. */
function room(value: number, step: number, half: number): number {
	if (step > 0) return (half - value) / step;
	if (step < 0) return (-half - value) / step;
	return Math.abs(value) <= half ? Infinity : -Infinity;
}

/**
 * The crop kept inside the turned photo (after a straighten change): unchanged when it fits,
 * else shrunk with its shape kept, about its own centre when that centre is on the photo, or
 * towards the frame's centre when that keeps more of it.
 */
export function fitCrop(image: Size, rotation: Rotation, crop: CropRect): CropRect {
	const frame = frameSize(image, rotation);
	const half = { x: image.width / 2, y: image.height / 2 };
	const a = crop.width / 2;
	const b = crop.height / 2;
	const cx = crop.x + a - frame.width / 2;
	const cy = crop.y + b - frame.height / 2;
	const [centreX, centreY] = toImageAxes(rotation, cx, cy);

	let ownCentre = 1;
	let frameCentre = 1;
	for (const [sx, sy] of CORNERS) {
		const [stepX, stepY] = toImageAxes(rotation, sx * a, sy * b);
		ownCentre = Math.min(ownCentre, room(centreX, stepX, half.x), room(centreY, stepY, half.y));
		const [cornerX, cornerY] = toImageAxes(rotation, cx + sx * a, cy + sy * b);
		frameCentre = Math.min(frameCentre, room(0, cornerX, half.x), room(0, cornerY, half.y));
	}
	if (ownCentre >= 1) return crop;

	const aboutOwn = ownCentre >= frameCentre;
	const k = aboutOwn ? ownCentre : frameCentre;
	const centre = aboutOwn ? { x: cx, y: cy } : { x: cx * k, y: cy * k };
	return {
		x: centre.x - k * a + frame.width / 2,
		y: centre.y - k * b + frame.height / 2,
		width: 2 * k * a,
		height: 2 * k * b,
	};
}

/** Whether every corner of the crop shows the photo. */
export function cropFits(image: Size, rotation: Rotation, crop: CropRect): boolean {
	const frame = frameSize(image, rotation);
	const slack = 1e-6 * Math.max(image.width, image.height);
	return CORNERS.every(([sx, sy]) => {
		const px = crop.x + ((sx + 1) / 2) * crop.width - frame.width / 2;
		const py = crop.y + ((sy + 1) / 2) * crop.height - frame.height / 2;
		const [x, y] = toImageAxes(rotation, px, py);
		return Math.abs(x) <= image.width / 2 + slack && Math.abs(y) <= image.height / 2 + slack;
	});
}

/** What a drag takes hold of: a corner, a side, or (`move`) the whole crop. */
export type CropHandle = ResizeHandle | 'move';

/** A corner or side of the crop: dragging it resizes the crop. */
export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** The crop with the handle moved by (dx, dy), no side closer than `minSize` to its opposite. */
function moved(crop: CropRect, handle: CropHandle, dx: number, dy: number, minSize: number) {
	if (handle === 'move') return { ...crop, x: crop.x + dx, y: crop.y + dy };
	let left = crop.x;
	let top = crop.y;
	let right = crop.x + crop.width;
	let bottom = crop.y + crop.height;
	if (handle.includes('w')) left = Math.min(left + dx, right - minSize);
	if (handle.includes('e')) right = Math.max(right + dx, left + minSize);
	if (handle.includes('n')) top = Math.min(top + dy, bottom - minSize);
	if (handle.includes('s')) bottom = Math.max(bottom + dy, top + minSize);
	return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The furthest the crop goes along (dx, dy) and still fits: the whole way, or where it stops. */
function furthest(
	image: Size,
	rotation: Rotation,
	crop: CropRect,
	handle: CropHandle,
	dx: number,
	dy: number,
	minSize: number
): CropRect {
	const whole = moved(crop, handle, dx, dy, minSize);
	if (cropFits(image, rotation, whole)) return whole;
	let fits = 0;
	let fails = 1;
	for (let i = 0; i < 40; i++) {
		const t = (fits + fails) / 2;
		if (cropFits(image, rotation, moved(crop, handle, dx * t, dy * t, minSize))) fits = t;
		else fails = t;
	}
	return moved(crop, handle, dx * fits, dy * fits, minSize);
}

/**
 * The crop after dragging a handle by (dx, dy) frame pixels. A side stops at the edge of the
 * photo while the other axis goes on (so a corner slides along an edge), and never comes closer
 * than `minSize` to the opposite side.
 */
export function dragCrop(
	image: Size,
	rotation: Rotation,
	crop: CropRect,
	handle: CropHandle,
	dx: number,
	dy: number,
	minSize = 1
): CropRect {
	const start = cropFits(image, rotation, crop) ? crop : fitCrop(image, rotation, crop);
	const across = furthest(image, rotation, start, handle, dx, 0, minSize);
	return furthest(image, rotation, across, handle, 0, dy, minSize);
}

/** Whether the crop is the whole photo (as opened, and after Reset), whatever the straighten angle. */
export function isWhole(image: Size, rotation: Rotation, crop: CropRect): boolean {
	const whole = fullCrop(image, rotation);
	const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
	return (
		near(crop.x, whole.x) &&
		near(crop.y, whole.y) &&
		near(crop.width, whole.width) &&
		near(crop.height, whole.height)
	);
}

/** One axis of a drawn crop: from where the drag began to where it is, at least `min` long. */
function drawnSpan(from: number, to: number, start: number, length: number, min: number) {
	const end = start + length;
	const clamp = (v: number) => Math.min(Math.max(v, start), end);
	const a = clamp(from);
	const b = clamp(to);
	const size = Math.min(Math.max(Math.abs(b - a), min), length);
	const low = b >= a ? a : a - size;
	return { at: Math.min(Math.max(low, start), end - size), size };
}

/**
 * A new crop drawn in one drag across the photo, between two frame points. It stays in the area
 * the whole-photo crop covers at this angle, so it always fits, and no side is under `minSize`.
 */
export function drawCrop(
	image: Size,
	rotation: Rotation,
	from: { x: number; y: number },
	to: { x: number; y: number },
	minSize = 1
): CropRect {
	const area = fitCrop(image, rotation, fullCrop(image, rotation));
	const across = drawnSpan(from.x, to.x, area.x, area.width, minSize);
	const down = drawnSpan(from.y, to.y, area.y, area.height, minSize);
	return { x: across.at, y: down.at, width: across.size, height: down.size };
}

/** The straighten slider's reach either way, in degrees. */
export const MAX_STRAIGHTEN = 45;

/** Where the frame sits on the editor's stage: as large as fits, centred. */
export function fitStage(frame: Size, stage: Size): { scale: number; left: number; top: number } {
	const scale = Math.min(stage.width / frame.width, stage.height / frame.height);
	return {
		scale,
		left: (stage.width - frame.width * scale) / 2,
		top: (stage.height - frame.height * scale) / 2,
	};
}
