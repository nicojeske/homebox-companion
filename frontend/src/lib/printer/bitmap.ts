/**
 * A small 1-bit image: one byte per dot while drawing (1 = black), packed to the printer's
 * row format (MSB first, rows top to bottom) only at the end.
 */
export class Bitmap {
	readonly dots: Uint8Array;

	constructor(
		readonly width: number,
		readonly height: number
	) {
		this.dots = new Uint8Array(width * height);
	}

	get(x: number, y: number): number {
		if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 0;
		return this.dots[y * this.width + x];
	}

	set(x: number, y: number, black = true): void {
		if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
		this.dots[y * this.width + x] = black ? 1 : 0;
	}

	fillRect(x: number, y: number, w: number, h: number): void {
		for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j);
	}

	/** Draw another bitmap's black dots onto this one at (x, y); clipped to this bitmap. */
	blit(source: Bitmap, x: number, y: number): void {
		for (let j = 0; j < source.height; j++) {
			for (let i = 0; i < source.width; i++) {
				if (source.dots[j * source.width + i]) this.set(x + i, y + j);
			}
		}
	}

	/** Bytes per packed row: the width rounded up to whole bytes. */
	get rowBytes(): number {
		return Math.ceil(this.width / 8);
	}

	/** 1 bit per dot, MSB = leftmost dot, set bit = black, `rowBytes` bytes per row. */
	pack(): Uint8Array {
		const rowBytes = this.rowBytes;
		const out = new Uint8Array(rowBytes * this.height);
		for (let y = 0; y < this.height; y++) {
			for (let x = 0; x < this.width; x++) {
				if (this.dots[y * this.width + x]) out[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
			}
		}
		return out;
	}
}
