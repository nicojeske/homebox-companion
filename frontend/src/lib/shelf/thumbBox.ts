/**
 * The box the AI may give for a thing on a several-things photo (#213): `[left, top, right,
 * bottom]` as fractions of the photo. It only cuts that card's thumbnail; the photo that is saved
 * stays whole.
 */
export type ThumbBox = [number, number, number, number];

/** Smaller than this (per side) is a guess, not a thing; larger than `WHOLE` of it cuts nothing. */
const MIN_SIDE = 0.03;
const WHOLE = 0.9;
/** Room left around the box. */
const PADDING = 1.1;

/** The box when it can be believed, else null. */
export function plausibleBox(box: unknown): ThumbBox | null {
	if (!Array.isArray(box) || box.length !== 4) return null;
	if (!box.every((v) => typeof v === 'number' && v >= 0 && v <= 1)) return null;
	const [left, top, right, bottom] = box as ThumbBox;
	const width = right - left;
	const height = bottom - top;
	if (width < MIN_SIDE || height < MIN_SIDE || width * height > WHOLE) return null;
	return [left, top, right, bottom];
}

/**
 * How an image of `width` × `height` pixels sits in a square frame so that the frame shows the
 * square around the box: the image's width and offsets, in percent of the frame.
 */
export function thumbCrop(
	[left, top, right, bottom]: ThumbBox,
	width: number,
	height: number
): { width: number; left: number; top: number } | null {
	if (!(width > 0) || !(height > 0)) return null;
	const wanted = Math.max((right - left) * width, (bottom - top) * height) * PADDING;
	const side = Math.min(wanted, width, height);
	const start = (from: number, to: number, size: number) =>
		Math.min(Math.max(((from + to) / 2) * size - side / 2, 0), size - side);
	const percent = (pixels: number) => (pixels / side) * 100;
	return {
		width: percent(width),
		left: 0 - percent(start(left, right, width)),
		top: 0 - percent(start(top, bottom, height)),
	};
}
