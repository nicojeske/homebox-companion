import type { Bitmap } from './bitmap';
import type { RollSettings } from './rollGeometry';

/**
 * The Phomemo M110 protocol: the bytes of one print job and the printer's replies.
 * Reverse engineered by the community; the byte table is in the research notes
 * (`docs/research/phomemo-m110-printing.md` on the `research/phomemo-m110-printing` branch).
 * Pure: no transport here. A printer link sends the job its own way (Web Serial in one write,
 * Web Bluetooth in paced chunks) and watches the replies.
 */

/** One job = one printed row. Kept in its parts because Web Bluetooth sends them separately. */
export interface M110Job {
	/** `1b 4e 0d <n>`: 1 slow .. 5 fast. */
	speed: Uint8Array;
	/** `1b 4e 04 <n>`: 1 light .. 15 dark. */
	density: Uint8Array;
	/** `1f 11 0a`: labels with gaps, so the printer feeds to the next label after the row. */
	media: Uint8Array;
	/** `1d 76 30 00 <wBytes LE16> <rows LE16>`: ESC/POS GS v 0 raster, mode 0. */
	rasterHeader: Uint8Array;
	/** 1 bit per dot, MSB first, rows top to bottom. */
	bitmap: Uint8Array;
	/** `1f f0 05 00 1f f0 03 00`: end of job; the printer answers it with done. */
	footer: Uint8Array;
}

const MEDIA_LABELS_WITH_GAPS = 0x0a;
const FOOTER = Uint8Array.from([0x1f, 0xf0, 0x05, 0x00, 0x1f, 0xf0, 0x03, 0x00]);

/** Status query for the battery level; answered with `1a 04 <percent>`. */
export const BATTERY_QUERY = Uint8Array.from([0x1f, 0x11, 0x08]);

/** The job printing `row` with the roll's speed and density. */
export function buildM110Job(row: Bitmap, roll: Pick<RollSettings, 'speed' | 'density'>): M110Job {
	const width = row.rowBytes;
	const rows = row.height;
	return {
		speed: Uint8Array.from([0x1b, 0x4e, 0x0d, roll.speed]),
		density: Uint8Array.from([0x1b, 0x4e, 0x04, roll.density]),
		media: Uint8Array.from([0x1f, 0x11, MEDIA_LABELS_WITH_GAPS]),
		rasterHeader: Uint8Array.from([
			0x1d,
			0x76,
			0x30,
			0x00,
			width & 0xff,
			width >> 8,
			rows & 0xff,
			rows >> 8,
		]),
		bitmap: row.pack(),
		footer: FOOTER.slice(),
	};
}

/** The whole job as one byte stream, in sending order. */
export function jobBytes(job: M110Job): Uint8Array {
	const parts = [job.speed, job.density, job.media, job.rasterHeader, job.bitmap, job.footer];
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

export interface M110Replies {
	/** `1a 0f 0c`: a job finished. */
	done: boolean;
	/** `1a 0b b8`: a job was cancelled or rejected. */
	rejected: boolean;
	/** `1a 04 <percent>`: the last battery reading in the bytes, if any. */
	battery: number | null;
}

/** What the printer said in `received` (bytes as they arrived, possibly split across reads). */
export function readReplies(received: Uint8Array): M110Replies {
	const replies: M110Replies = { done: false, rejected: false, battery: null };
	for (let i = 0; i + 2 < received.length; i++) {
		if (received[i] !== 0x1a) continue;
		const [kind, value] = [received[i + 1], received[i + 2]];
		if (kind === 0x0f && value === 0x0c) replies.done = true;
		else if (kind === 0x0b && value === 0xb8) replies.rejected = true;
		else if (kind === 0x04) replies.battery = value;
	}
	return replies;
}
