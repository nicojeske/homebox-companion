import { describe, expect, it } from 'vitest';
import { decodeRegion } from './region';

// A phone held upright: the camera delivers a 1080x1920 portrait frame, shown full-bleed
// (object-fit: cover) in a 390x700 view.
const PORTRAIT_FRAME = { width: 1080, height: 1920 };
const PHONE_VIEW = { width: 390, height: 700 };

describe('decodeRegion', () => {
	it('reads the finder area of the frame at the camera resolution', () => {
		// Cover scale is max(390/1080, 700/1920) = 0.3646, so the view shows 1069.7x1920 frame px
		// centred (5.1 px cut at each side). The finder 30..360 x 200..500 is then
		// 87.4..992.5 x 548.6..1371.4 in the frame.
		const r = decodeRegion(PORTRAIT_FRAME, PHONE_VIEW, { x: 30, y: 200, width: 330, height: 300 });
		// Whole frame pixels (rounded outwards): a fractional source offset would resample the
		// frame and blur the edges of 2-pixel modules.
		expect([r.sx, r.sy, r.sw, r.sh]).toEqual([87, 548, 906, 824]);
		// Under the cap: decoded at the frame's own resolution, not shrunk to 400 px
		expect([r.dw, r.dh]).toEqual([906, 824]);
	});

	it('scales a region larger than the cap down to 1280 px on its long side', () => {
		// A 4K landscape frame shown at its own aspect: the whole view is the finder.
		const r = decodeRegion(
			{ width: 3840, height: 2160 },
			{ width: 1280, height: 720 },
			{ x: 0, y: 0, width: 1280, height: 720 }
		);
		expect([r.sx, r.sy, r.sw, r.sh]).toEqual([0, 0, 3840, 2160]);
		expect([r.dw, r.dh]).toEqual([1280, 720]);
	});

	it('reaches past the corners by a margin, so a code partly outside still reads', () => {
		// 15% of the finder on each side: 30..360 grows by 49.5 px to -19.5..409.5, which the
		// frame cuts at its edges (0..1080); 200..500 grows by 45 px to 155..545 (425.1..1494.9).
		const r = decodeRegion(
			PORTRAIT_FRAME,
			PHONE_VIEW,
			{ x: 30, y: 200, width: 330, height: 300 },
			0.15
		);
		expect([r.sx, r.sy, r.sw, r.sh]).toEqual([0, 425, 1080, 1070]);
	});

	it('keeps the finder inside the frame', () => {
		const r = decodeRegion(PORTRAIT_FRAME, PHONE_VIEW, { x: -50, y: -50, width: 600, height: 900 });
		expect(r.sx).toBeGreaterThanOrEqual(0);
		expect(r.sy).toBeGreaterThanOrEqual(0);
		expect(r.sx + r.sw).toBeLessThanOrEqual(1080);
		expect(r.sy + r.sh).toBeLessThanOrEqual(1920);
	});

	it('falls back to the whole frame before the view has a size', () => {
		const r = decodeRegion(
			{ width: 640, height: 480 },
			{ width: 0, height: 0 },
			{ x: 0, y: 0, width: 0, height: 0 }
		);
		expect([r.sx, r.sy, r.sw, r.sh, r.dw, r.dh]).toEqual([0, 0, 640, 480, 640, 480]);
	});
});
