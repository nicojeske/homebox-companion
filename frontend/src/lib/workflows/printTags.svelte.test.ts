import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: { get: vi.fn(), setNextTagNumber: vi.fn(), reserve: vi.fn() },
}));

import { printer, type PrinterState } from '$lib/api/printer';
import { Bitmap } from '$lib/printer/bitmap';
import { fakePrinterTransport, type FakePrinterOptions } from '$lib/printer/fakeLink';
import { PickerDismissedError } from '$lib/printer/link';
import { uiStore } from '$lib/stores/ui.svelte';
import { PrinterDeviceService } from './printerDevice.svelte';
import { PrinterSettingsService } from './printerSettings.svelte';
import { PrintTagsService } from './printTags.svelte';
import { TagPrintService, type TagPair } from './tagPrint.svelte';

const serverState: PrinterState = {
	next_tag_number: 1281,
	is_set: true,
	hint: 1281,
	running_low: false,
	reserve_from: 1281,
	ceiling_warning: false,
	highest_asset_id: 999_234,
	roll: { x_offset: 58, gap: 16, row_height: 75, density: 6, speed: 1 },
};

let settings: PrinterSettingsService;
let drawn: TagPair[];

/** The server's reserve: consecutive numbers from its Next tag number, which moves on. */
function serverReserve(start = 1281) {
	let next = start;
	vi.mocked(printer.reserve).mockImplementation(async (count) => {
		const numbers = Array.from({ length: count }, (_, i) => next + i);
		next += count;
		return {
			numbers,
			state: { ...serverState, next_tag_number: next, reserve_from: next },
		};
	});
}

beforeEach(async () => {
	vi.clearAllMocks();
	uiStore.clearAllToasts();
	vi.mocked(printer.get).mockResolvedValue(serverState);
	serverReserve();
	settings = new PrinterSettingsService({ printingAvailable: true });
	await settings.load();
	drawn = [];
});

function setup(link: FakePrinterOptions | ((linkIndex: number) => FakePrinterOptions) = {}) {
	const transport = fakePrinterTransport(link);
	const device = new PrinterDeviceService(
		{
			storage: null,
			transport,
			renderTestRow: async () => new Bitmap(384, 75),
			renderRulerRow: async () => new Bitmap(384, 75),
			doneTimeoutMs: 30,
			batteryTimeoutMs: 30,
		},
		settings
	);
	const tagPrint = new TagPrintService(
		{
			storage: null,
			renderRow: async (pair) => {
				drawn.push(pair);
				return new Bitmap(384, 75);
			},
		},
		device,
		settings
	);
	const screen = new PrintTagsService(tagPrint, settings, device);
	return { screen, transport, tagPrint };
}

describe('row count and range', () => {
	it('defaults to 10 rows and shows the 20 numbers the batch takes', () => {
		const { screen } = setup();

		expect(screen.rowCount).toBe(10);
		expect(screen.range).toBe('001-281 to 001-300');
	});

	it('keeps the row count between 1 and 50', () => {
		const { screen } = setup();

		screen.setRowCount(0);
		expect(screen.rowCount).toBe(1);
		expect(screen.range).toBe('001-281 to 001-282');
		screen.setRowCount(51);
		expect(screen.rowCount).toBe(50);
		screen.setRowCount(Number.NaN);
		expect(screen.rowCount).toBe(50);
		screen.setRowCount(12.7);
		expect(screen.rowCount).toBe(12);
	});

	it('shows no range and cannot print until the Next tag number is set', async () => {
		vi.mocked(printer.get).mockResolvedValue({
			...serverState,
			next_tag_number: null,
			is_set: false,
			reserve_from: null,
		});
		await settings.load();
		const { screen } = setup();

		expect(screen.range).toBeNull();
		expect(screen.disabledReason).toBe('Set the Next tag number in Settings → Printer');
	});

	it('cannot print a batch that would reach 999-000, and shows no range for it', async () => {
		vi.mocked(printer.get).mockResolvedValue({
			...serverState,
			next_tag_number: 998_990,
			reserve_from: 998_990,
		});
		await settings.load();
		const { screen } = setup();

		expect(screen.disabledReason).toBe('Only 10 tag numbers are left before 999-000.');
		expect(screen.range).toBeNull();
		screen.setRowCount(5);
		expect(screen.disabledReason).toBeNull();
		expect(screen.range).toBe('998-990 to 998-999');
	});

	it('says none are left at 999-000', async () => {
		vi.mocked(printer.get).mockResolvedValue({
			...serverState,
			next_tag_number: 999_000,
			reserve_from: 999_000,
		});
		await settings.load();
		const { screen } = setup();
		screen.setRowCount(1);

		expect(screen.disabledReason).toBe('No tag numbers are left before 999-000.');
		expect(screen.range).toBeNull();
	});

	it("starts the range past Homebox's highest tag number, as the reservation will", async () => {
		vi.mocked(printer.get).mockResolvedValue({ ...serverState, reserve_from: 2001 });
		await settings.load();
		const { screen } = setup();
		screen.setRowCount(2);

		expect(screen.range).toBe('002-001 to 002-004');
	});
});

describe('printing a batch', () => {
	it('reserves all numbers at once and prints one row each, with progress', async () => {
		const { screen, transport } = setup();
		screen.setRowCount(3);

		await screen.print();

		expect(printer.reserve).toHaveBeenCalledTimes(1);
		expect(printer.reserve).toHaveBeenCalledWith(6);
		expect(settings.state?.next_tag_number).toBe(1287);
		expect(drawn).toEqual([
			[1281, 1282],
			[1283, 1284],
			[1285, 1286],
		]);
		expect(transport.links[0].jobs).toHaveLength(3);
		expect(screen.batch?.phase).toBe('done');
		expect(screen.rows.map((r) => r.status)).toEqual(['printed', 'printed', 'printed']);
		expect(screen.range).toBe('001-287 to 001-292');
		expect(uiStore.toasts.at(-1)?.message).toBe('Printed 6 tags: 001-281 to 001-286');
	});

	it('shows each row printing in turn', async () => {
		const { screen } = setup();
		screen.setRowCount(2);
		const seen: string[] = [];

		const printing = screen.print();
		let done = false;
		void printing.then(() => (done = true));
		while (!done) {
			const now = screen.rows.map((r) => r.status).join(',');
			if (now && now !== seen.at(-1)) seen.push(now);
			await new Promise((resolve) => setTimeout(resolve, 0));
		}

		expect(seen).toEqual(['printing,waiting', 'printed,printing', 'printed,printed']);
	});
});

describe('a failed batch', () => {
	async function failAtRow3() {
		const fixture = setup((n) => (n === 0 ? { replies: ['done', 'done', 'silent'] } : {}));
		fixture.screen.setRowCount(4);
		await fixture.screen.print();
		return fixture;
	}

	it('stops at the failed row and shows which rows printed', async () => {
		const { screen } = await failAtRow3();

		expect(screen.batch?.phase).toBe('failed');
		expect(screen.batch?.error).toMatch(/didn't confirm row 3/);
		expect(screen.rows.map((r) => r.status)).toEqual(['printed', 'printed', 'failed', 'waiting']);
	});

	it('Resume finishes from the failed row with the same numbers', async () => {
		const { screen, transport } = await failAtRow3();
		drawn = [];

		await screen.resume();

		expect(printer.reserve).toHaveBeenCalledTimes(1);
		expect(drawn).toEqual([
			[1285, 1286],
			[1287, 1288],
		]);
		expect(transport.links[1].jobs).toHaveLength(2);
		expect(screen.batch?.phase).toBe('done');
		expect(screen.rows.map((r) => r.status)).toEqual(['printed', 'printed', 'printed', 'printed']);
	});

	it('Stop here leaves the rest as gaps', async () => {
		const { screen, transport } = await failAtRow3();

		screen.stopHere();

		expect(screen.batch?.phase).toBe('stopped');
		expect(screen.rows.map((r) => r.status)).toEqual(['printed', 'printed', 'skipped', 'skipped']);
		expect(transport.links).toHaveLength(1);
		expect(settings.state?.next_tag_number).toBe(1289);
	});

	it('Stop here makes only the printed rows the last print', async () => {
		const { screen, tagPrint } = await failAtRow3();

		screen.stopHere();

		expect(tagPrint.lastPrint).toEqual([
			[1281, 1282],
			[1283, 1284],
		]);
	});

	it('a new batch waits until the failed one is resumed or stopped', async () => {
		const { screen } = await failAtRow3();

		expect(screen.disabledReason).toBe('Resume or Stop here first.');
		await screen.print();
		expect(printer.reserve).toHaveBeenCalledTimes(1);

		screen.stopHere();
		expect(screen.disabledReason).toBeNull();
	});

	it('a connect failure before the numbers are in still shows the reserved batch to resume', async () => {
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		vi.mocked(printer.reserve).mockImplementation(async (count) => {
			await held;
			const numbers = Array.from({ length: count }, (_, i) => 1281 + i);
			return { numbers, state: { ...serverState, next_tag_number: 1281 + count } };
		});
		const { screen } = setup((n) => (n === 0 ? { connectError: new Error('Port busy') } : {}));
		screen.setRowCount(2);

		const printing = screen.print();
		await new Promise((resolve) => setTimeout(resolve, 5));
		release();
		await printing;

		expect(screen.batch?.phase).toBe('failed');
		expect(screen.canResume).toBe(true);
		expect(screen.rows.map((r) => r.status)).toEqual(['failed', 'waiting']);
		expect(uiStore.toasts.at(-1)?.message).toMatch(/001-281 to 001-284/);
	});

	it('a dismissed picker leaves the screen as it was, the reserved numbers as gaps', async () => {
		const { screen } = setup({ connectError: new PickerDismissedError() });

		await screen.print();

		expect(screen.batch).toBeNull();
		expect(uiStore.toasts).toHaveLength(0);
		expect(settings.state?.next_tag_number).toBe(1301);
	});

	it('a refused reservation ends the batch with the reason and nothing printed', async () => {
		vi.mocked(printer.reserve).mockRejectedValue(new Error('999-000 would be reached'));
		const { screen, transport } = setup();

		await screen.print();

		expect(screen.batch?.phase).toBe('failed');
		expect(screen.batch?.error).toBe('999-000 would be reached');
		expect(screen.rows).toEqual([]);
		expect(screen.canResume).toBe(false);
		expect(transport.links[0].jobs).toHaveLength(0);
	});
});

describe('Reprint last on the screen', () => {
	it('prints the last numbers again with progress, reserving nothing', async () => {
		const { screen, tagPrint } = setup();
		screen.setRowCount(2);
		await screen.print();
		drawn = [];

		await screen.reprintLast();

		expect(printer.reserve).toHaveBeenCalledTimes(1);
		expect(drawn).toEqual(tagPrint.lastPrint);
		expect(screen.batch?.kind).toBe('reprint');
		expect(screen.batch?.phase).toBe('done');
		expect(settings.state?.next_tag_number).toBe(1285);
	});

	it('Resume after a failed reprint continues it without reserving', async () => {
		const { screen } = setup((n) => (n === 1 ? { replies: ['silent'] } : {}));
		screen.setRowCount(2);
		await screen.print();
		await screen.reprintLast();
		expect(screen.batch?.phase).toBe('failed');

		await screen.resume();

		expect(printer.reserve).toHaveBeenCalledTimes(1);
		expect(screen.batch?.phase).toBe('done');
	});
});
