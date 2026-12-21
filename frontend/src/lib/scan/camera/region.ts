/**
 * Which part of a camera frame the decoder reads: the area under the finder, at the camera's
 * own resolution (asset tags are 20x10 mm, so the old 400 px square lost them), capped so one
 * decode stays fast on a phone.
 */

export interface Size {
	width: number;
	height: number;
}

export interface Rect extends Size {
	x: number;
	y: number;
}

/** Source rectangle in frame pixels (`sx..sh`) and the size it is decoded at (`dw`, `dh`). */
export interface DecodeRegion {
	sx: number;
	sy: number;
	sw: number;
	sh: number;
	dw: number;
	dh: number;
}

/** Longest side, in pixels, a region is decoded at. */
export const MAX_DECODE_SIDE = 1280;

/**
 * The frame area under `finder` (in view pixels) when a `frame` is shown full-bleed in `view`
 * with `object-fit: cover`, grown by `margin` (a share of the finder's size) on each side so a
 * code reaching past the corners still reads. Before the view has a size, the whole frame.
 */
export function decodeRegion(frame: Size, view: Size, finder: Rect, margin = 0): DecodeRegion {
	let sx = 0;
	let sy = 0;
	let sw = frame.width;
	let sh = frame.height;

	if (view.width > 0 && view.height > 0 && finder.width > 0 && finder.height > 0) {
		const scale = Math.max(view.width / frame.width, view.height / frame.height);
		const offsetX = (frame.width - view.width / scale) / 2;
		const offsetY = (frame.height - view.height / scale) / 2;
		const growX = finder.width * margin;
		const growY = finder.height * margin;
		// Whole frame pixels, rounded outwards: a fractional source offset makes drawImage
		// resample the frame, which blurs the edges of small modules.
		const left = Math.max(0, Math.floor(offsetX + (finder.x - growX) / scale));
		const top = Math.max(0, Math.floor(offsetY + (finder.y - growY) / scale));
		const right = Math.min(
			frame.width,
			Math.ceil(offsetX + (finder.x + finder.width + growX) / scale)
		);
		const bottom = Math.min(
			frame.height,
			Math.ceil(offsetY + (finder.y + finder.height + growY) / scale)
		);
		if (right > left && bottom > top) {
			sx = left;
			sy = top;
			sw = right - left;
			sh = bottom - top;
		}
	}

	const shrink = Math.min(1, MAX_DECODE_SIDE / Math.max(sw, sh));
	return {
		sx,
		sy,
		sw,
		sh,
		dw: Math.max(1, Math.round(sw * shrink)),
		dh: Math.max(1, Math.round(sh * shrink)),
	};
}
