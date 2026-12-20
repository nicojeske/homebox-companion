import { describe, expect, it } from 'vitest';
import { Bitmap } from './bitmap';
import { PrintError, printRows } from './driver';
import { FakePrinterLink } from './fakeLink';
import { PickerDismissedError } from './link';

const hex = (bytes: Uint8Array) =>
	Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');

const roll = { speed: 1, density: 6 };
const rows = (n: number) => Array.from({ length: n }, () => new Bitmap(384, 75));
const fast = { doneTimeoutMs: 30, batteryTimeoutMs: 30 };

describe('printRows', () => {
	it('sends one job per row with the roll settings and closes the link afterwards', async () => {
		const link = new FakePrinterLink();

		await printRows(link, rows(2), roll, fast);

		expect(link.jobs).toHaveLength(2);
		expect(hex(link.jobs[0].speed)).toBe('1b 4e 0d 01');
		expect(hex(link.jobs[0].density)).toBe('1b 4e 04 06');
		expect(link.isOpen).toBe(false);
		expect(link.closeCount).toBe(1);
	});

	it('waits for the done reply of each row before sending the next', async () => {
		const link = new FakePrinterLink();
		const printed: number[] = [];

		await printRows(link, rows(3), roll, {
			...fast,
			onRowPrinted: (index) => printed.push(index),
		});

		expect(printed).toEqual([0, 1, 2]);
		expect(link.log).toEqual(['job', 'done', 'job', 'done', 'job', 'done', 'battery?']);
	});

	it('catches a done reply that arrives while the job is still being written', async () => {
		const link = new FakePrinterLink({ replyTiming: 'during-write' });

		await expect(printRows(link, rows(1), roll, fast)).resolves.toBeTruthy();
	});

	it('reports a missing done reply, stops there and closes the link', async () => {
		const link = new FakePrinterLink({ replies: ['done', 'silent', 'done'] });

		const error = await printRows(link, rows(3), roll, fast).catch((e) => e);

		expect(error).toBeInstanceOf(PrintError);
		expect(error.failure).toBe('no-reply');
		expect(error.printedRows).toBe(1);
		expect(error.message).toMatch(/didn't confirm row 2/);
		expect(link.jobs).toHaveLength(2);
		expect(link.isOpen).toBe(false);
	});

	it('numbers rows from firstRow when a print resumes part way through', async () => {
		const link = new FakePrinterLink({ replies: ['done', 'silent'] });
		const printed: number[] = [];

		const error = await printRows(link, rows(3), roll, {
			...fast,
			firstRow: 4,
			onRowPrinted: (index) => printed.push(index),
		}).catch((e) => e);

		expect(printed).toEqual([4]);
		expect(error.printedRows).toBe(5);
		expect(error.message).toMatch(/didn't confirm row 6/);
	});

	it('reports a job the printer rejected', async () => {
		const link = new FakePrinterLink({ replies: ['rejected'] });

		const error = await printRows(link, rows(1), roll, fast).catch((e) => e);

		expect(error.failure).toBe('rejected');
		expect(error.printedRows).toBe(0);
	});

	it('reports a failed connect without writing anything', async () => {
		const link = new FakePrinterLink({ connectError: new Error('Failed to open serial port.') });

		const error = await printRows(link, rows(1), roll, fast).catch((e) => e);

		expect(error.failure).toBe('connect');
		expect(error.message).toMatch(/Couldn't connect to the printer/);
		expect(error.message).toMatch(/Failed to open serial port/);
		expect(link.jobs).toHaveLength(0);
	});

	it('says so plainly when the picker was closed without a printer', async () => {
		const link = new FakePrinterLink({ connectError: new PickerDismissedError() });

		const error = await printRows(link, rows(1), roll, fast).catch((e) => e);

		expect(error.failure).toBe('dismissed');
		expect(error.message).toBe('No printer was chosen.');
	});

	it('reports a failed write and closes the link', async () => {
		const link = new FakePrinterLink({ writeErrorAtJob: 1 });

		const error = await printRows(link, rows(2), roll, fast).catch((e) => e);

		expect(error.failure).toBe('write');
		expect(error.printedRows).toBe(1);
		expect(link.isOpen).toBe(false);
	});

	it('connects first and takes rows still being drawn, so the picker keeps the click', async () => {
		const link = new FakePrinterLink();
		let drawn!: (rows: Bitmap[]) => void;
		const drawing = new Promise<Bitmap[]>((resolve) => (drawn = resolve));

		const printing = printRows(link, drawing, roll, fast);
		await Promise.resolve();
		expect(link.connectCount).toBe(1);
		drawn(rows(2));

		await printing;
		expect(link.jobs).toHaveLength(2);
	});

	it('closes the link when drawing the rows fails', async () => {
		const link = new FakePrinterLink();

		await expect(
			printRows(link, Promise.reject(new Error('font missing')), roll, fast)
		).rejects.toThrow('font missing');
		expect(link.isOpen).toBe(false);
		expect(link.jobs).toHaveLength(0);
	});

	it('asks for the battery after the print and returns the reading', async () => {
		const link = new FakePrinterLink({ name: 'M110', battery: 82 });

		const outcome = await printRows(link, rows(1), roll, fast);

		expect(outcome).toEqual({ printerName: 'M110', battery: 82 });
		expect(hex(link.sent.at(-1)!)).toBe('1f 11 08');
	});

	it('skips the battery query when the link already dropped', async () => {
		const link = new FakePrinterLink({ battery: 82, dropAfterLastJob: true });

		const outcome = await printRows(link, rows(1), roll, fast);

		expect(outcome.battery).toBeNull();
		expect(link.log).not.toContain('battery?');
	});

	it('returns no battery reading when the printer does not answer the query', async () => {
		const link = new FakePrinterLink({ battery: null });

		const outcome = await printRows(link, rows(1), roll, fast);

		expect(outcome.battery).toBeNull();
	});
});
