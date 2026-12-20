import { describe, expect, it } from 'vitest';
import { Bitmap } from './bitmap';
import { BATTERY_QUERY, buildM110Job, jobBytes, readReplies } from './m110';

const hex = (bytes: Uint8Array) =>
	Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');

describe('M110 job builder', () => {
	it('emits speed, density, gap mode, the raster command and the footer, in that order', () => {
		// 16 x 2 dots: top-left and bottom-right black -> rows 80 00 / 00 01.
		const row = new Bitmap(16, 2);
		row.set(0, 0);
		row.set(15, 1);

		const job = buildM110Job(row, { speed: 1, density: 6 });

		expect(hex(jobBytes(job))).toBe(
			[
				'1b 4e 0d 01', // speed 1
				'1b 4e 04 06', // density 6
				'1f 11 0a', // labels with gaps
				'1d 76 30 00 02 00 02 00', // GS v 0: 2 bytes wide, 2 rows
				'80 00 00 01', // the bitmap, MSB first
				'1f f0 05 00 1f f0 03 00', // footer
			].join(' ')
		);
	});

	it('takes speed and density from the roll settings', () => {
		const job = buildM110Job(new Bitmap(8, 1), { speed: 3, density: 15 });

		expect(hex(job.speed)).toBe('1b 4e 0d 03');
		expect(hex(job.density)).toBe('1b 4e 04 0f');
	});

	it('frames a full tag row as 48 bytes by 75 rows', () => {
		const job = buildM110Job(new Bitmap(384, 75), { speed: 1, density: 6 });

		expect(hex(job.rasterHeader)).toBe('1d 76 30 00 30 00 4b 00');
		expect(job.bitmap.length).toBe(48 * 75);
	});

	it('writes the row count little-endian when it passes 255', () => {
		const job = buildM110Job(new Bitmap(384, 300), { speed: 1, density: 6 });

		expect(hex(job.rasterHeader)).toBe('1d 76 30 00 30 00 2c 01');
	});
});

describe('M110 replies', () => {
	it('asks for the battery with 1f 11 08', () => {
		expect(hex(BATTERY_QUERY)).toBe('1f 11 08');
	});

	it('reads done, rejected and battery replies out of the received bytes', () => {
		const received = Uint8Array.from([0x1a, 0x0f, 0x0c, 0x1a, 0x04, 0x52, 0x1a, 0x0b, 0xb8]);

		expect(readReplies(received)).toEqual({ done: true, rejected: true, battery: 82 });
	});

	it('finds nothing in unrelated bytes', () => {
		expect(readReplies(Uint8Array.from([0x00, 0x1a, 0x07, 0x01]))).toEqual({
			done: false,
			rejected: false,
			battery: null,
		});
	});
});
