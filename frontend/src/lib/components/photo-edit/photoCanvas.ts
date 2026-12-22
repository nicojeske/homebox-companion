/**
 * The browser's side of Crop & rotate: decoding the photo, drawing the preview and encoding the
 * saved copy. Kept apart from `CropRotateEditor.svelte` so its tests swap it for a fake (jsdom
 * has no canvas) and from the maths in `$lib/photos/cropRotate`.
 */
import type { Matrix, OutputPlan } from '$lib/photos/cropRotate';
import { CANVAS_COLORS } from '$lib/utils/canvas-colors';

/** A photo the browser has decoded, upright as its EXIF orientation says. */
export interface DecodedPhoto {
	source: CanvasImageSource;
	width: number;
	height: number;
	/** Frees the decoded pixels. */
	close: () => void;
}

function loadImage(file: File): Promise<DecodedPhoto | null> {
	const url = URL.createObjectURL(file);
	return new Promise((resolve) => {
		const img = new Image();
		img.onload = () =>
			resolve({
				source: img,
				width: img.naturalWidth,
				height: img.naturalHeight,
				close: () => URL.revokeObjectURL(url),
			});
		img.onerror = () => {
			URL.revokeObjectURL(url);
			resolve(null);
		};
		img.src = url;
	});
}

/** The decoded photo, or null when the browser can't draw it (a HEIC outside Safari, say). */
export async function decodePhoto(file: File): Promise<DecodedPhoto | null> {
	if (typeof createImageBitmap === 'function') {
		try {
			const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
			return {
				source: bitmap,
				width: bitmap.width,
				height: bitmap.height,
				close: () => bitmap.close(),
			};
		} catch {
			// Some browsers decode with <img> what createImageBitmap refuses; try that.
		}
	}
	return loadImage(file);
}

/** A rectangle on the preview canvas, in canvas pixels. */
export interface CanvasRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * The preview: the photo drawn by `matrix` on the editor's dark ground, the part outside the
 * crop dimmed (the crop itself is never tinted).
 */
export function drawPreview(
	canvas: HTMLCanvasElement,
	photo: DecodedPhoto,
	matrix: Matrix,
	crop: CanvasRect
): void {
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	const { width, height } = canvas;
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.fillStyle = CANVAS_COLORS.background;
	ctx.fillRect(0, 0, width, height);
	ctx.setTransform(...matrix);
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(photo.source, 0, 0);
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.fillStyle = CANVAS_COLORS.dimOverlay;
	ctx.fillRect(0, 0, width, crop.y);
	ctx.fillRect(0, crop.y + crop.height, width, height - crop.y - crop.height);
	ctx.fillRect(0, crop.y, crop.x, crop.height);
	ctx.fillRect(crop.x + crop.width, crop.y, width - crop.x - crop.width, crop.height);
}

/** The saved copy as a Blob of `type`, or null when the browser couldn't encode it. */
export function encodePhoto(
	photo: DecodedPhoto,
	plan: OutputPlan,
	type: string,
	quality: number
): Promise<Blob | null> {
	const canvas = document.createElement('canvas');
	canvas.width = plan.width;
	canvas.height = plan.height;
	const ctx = canvas.getContext('2d');
	if (!ctx) return Promise.resolve(null);
	if (type === 'image/jpeg') {
		// A JPEG has no transparency: the half pixel at a straightened edge is the editor's ground.
		ctx.fillStyle = CANVAS_COLORS.background;
		ctx.fillRect(0, 0, plan.width, plan.height);
	}
	ctx.setTransform(...plan.matrix);
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(photo.source, 0, 0);
	return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}
