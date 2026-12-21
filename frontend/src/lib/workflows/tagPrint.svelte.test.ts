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
import {
	LAST_PRINT_STORAGE_KEY,
	TagPrintError,
	TagPrintService,
	describeTags,
	pairUp,
	type TagPair,
} from './tagPrint.svelte';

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

function memoryStorage() {
	const store = new Map<string, string>();
	return {
		store,
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => void store.set(k, v),
		removeItem: (k: string) => void store.delete(k),
	};
}

let settings: PrinterSettingsService;
let storage: ReturnType<typeof memoryStorage>;
/** The pairs drawn, in order: which numbers went to the printer. */
let drawn: TagPair[];

beforeEach(async () => {
	vi.clearAllMocks();
	uiStore.clearAllToasts();
	vi.mocked(printer.get).mockResolvedValue(serverState);
	settings = new PrinterSettingsService({ printingAvailable: true });
	await settings.load();
	storage = memoryStorage();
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
	const service = new TagPrintService(
		{
			storage,
			renderRow: async (pair) => {
				drawn.push(pair);
				return new Bitmap(384, 75);
			},
		},
		device,
		settings
	);
	return { service, transport, device };
}

const batch: TagPair[] = [
	[1281, 1282],
	[1283, 1284],
	[1285, 1286],
];

describe('printing tag numbers', () => {
	it('draws each pair as one row and sends one job per row, reporting progress', async () => {
		const { service, transport } = setup();
		const printed: number[] = [];

		const run = await service.print(batch, { onRowPrinted: (row) => printed.push(row) });

		expect(drawn).toEqual(batch);
		expect(transport.links[0].jobs).toHaveLength(3);
		expect(printed).toEqual([0, 1, 2]);
		expect(run.pairs).toEqual(batch);
	});
});

describe('one print at a time', () => {
	it('refuses a print while another runs, without taking its numbers as the last print', async () => {
		const { service, transport } = setup();

		const first = service.print(batch);
		const second = await service.print([[9000, 9001]]).catch((e) => e);
		await first;

		expect(second).toBeInstanceOf(TagPrintError);
		expect(second.message).toMatch(/busy/);
		expect(transport.links).toHaveLength(1);
		expect(service.lastPrint).toEqual(batch);
	});
});

describe('Reprint last', () => {
	it('remembers the numbers of the last print in this browser', async () => {
		const { service } = setup();

		await service.print(batch);

		expect(service.lastPrint).toEqual(batch);
		expect(JSON.parse(storage.store.get(LAST_PRINT_STORAGE_KEY)!)).toEqual(batch);
		expect(setup().service.lastPrint).toEqual(batch);
	});

	it('prints the last numbers again without reserving or moving the Next tag number', async () => {
		const { service, transport } = setup();
		await service.print([[1281, 1282]]);
		drawn = [];

		await service.reprintLast();

		expect(drawn).toEqual([[1281, 1282]]);
		expect(transport.links).toHaveLength(2);
		expect(uiStore.toasts.at(-1)?.message).toBe('Reprinted 001-281 and 001-282');
		expect(printer.reserve).not.toHaveBeenCalled();
		expect(settings.state?.next_tag_number).toBe(1281);
	});

	it('has nothing to reprint before the first print', async () => {
		const { service, transport } = setup();

		expect(service.lastPrint).toBeNull();
		await expect(service.reprintLast()).resolves.toBeNull();
		expect(transport.links).toHaveLength(0);
	});

	it('ignores a broken stored value', () => {
		storage.store.set(LAST_PRINT_STORAGE_KEY, '[[1, "x"]]');

		expect(setup().service.lastPrint).toBeNull();
	});
});

describe('numbers still being reserved', () => {
	it('connects first, then prints the numbers once the reservation is in', async () => {
		const { service, transport } = setup();
		let reserved!: (pairs: TagPair[]) => void;
		const reservation = new Promise<TagPair[]>((resolve) => (reserved = resolve));

		const printing = service.print(reservation);
		await Promise.resolve();
		await Promise.resolve();
		expect(transport.links[0].connectCount).toBe(1);
		reserved([[1281, 1282]]);

		const run = await printing;
		expect(run.pairs).toEqual([[1281, 1282]]);
		expect(service.lastPrint).toEqual([[1281, 1282]]);
	});

	it('takes numbers reserved from the server, paired into rows', async () => {
		vi.mocked(printer.reserve).mockResolvedValue({
			numbers: [1281, 1282, 1283, 1284],
			state: { ...serverState, next_tag_number: 1285, reserve_from: 1285 },
		});
		const { service } = setup();

		const run = await service.print(settings.reserve(4).then(pairUp));

		expect(run.pairs).toEqual([
			[1281, 1282],
			[1283, 1284],
		]);
		expect(settings.state?.next_tag_number).toBe(1285);
	});

	it('a refused reservation fails the print, toasts the reason and keeps the last print', async () => {
		const { service } = setup();
		await service.print([[1000, 1001]]);
		vi.mocked(printer.reserve).mockRejectedValue(
			new Error('Set the Next tag number in Settings → Printer')
		);

		const error = await service.print(settings.reserve(2).then(pairUp)).catch((e) => e);

		expect(error).toBeInstanceOf(TagPrintError);
		expect(error.pairs).toBeNull();
		expect(service.lastPrint).toEqual([[1000, 1001]]);
		const toast = uiStore.toasts.at(-1)!;
		expect(toast.type).toBe('error');
		expect(toast.message).toMatch(/Set the Next tag number/);
		expect(toast.action).toBeUndefined();
	});
});

describe('a failed print', () => {
	it('stops at the failed row and says which rows printed', async () => {
		const { service, transport } = setup({ replies: ['done', 'silent'] });
		const printed: number[] = [];

		const error = await service
			.print(batch, { onRowPrinted: (row) => printed.push(row) })
			.catch((e) => e);

		expect(error).toBeInstanceOf(TagPrintError);
		expect(error.failure).toBe('no-reply');
		expect(error.failedRow).toBe(1);
		expect(error.pairs).toEqual(batch);
		expect(printed).toEqual([0]);
		expect(transport.links[0].jobs).toHaveLength(2);
	});

	it('toasts the numbers and offers Reprint last, which prints them again', async () => {
		const { service, transport } = setup({ connectError: new Error('Failed to open port') });

		await service.print([[1281, 1282]]).catch(() => {});

		const toast = uiStore.toasts.at(-1)!;
		expect(toast.type).toBe('error');
		expect(toast.message).toMatch(/001-281 and 001-282/);
		expect(toast.message).toMatch(/Couldn't connect to the printer/);
		expect(toast.action?.label).toBe('Reprint last');

		drawn = [];
		if (toast.action && 'run' in toast.action) toast.action.run();
		await vi.waitFor(() => expect(transport.links).toHaveLength(2));
		await vi.waitFor(() => expect(drawn).toEqual([[1281, 1282]]));
	});

	it('Resume prints from the failed row with the same numbers', async () => {
		// The first print stops at row 2; the printer works again for the resume.
		const { service, transport } = setup((n) => (n === 0 ? { replies: ['done', 'silent'] } : {}));
		const failed = (await service.print(batch).catch((e) => e)) as TagPrintError;
		drawn = [];
		const printed: number[] = [];

		await service.print(batch, {
			fromRow: failed.failedRow,
			onRowPrinted: (row) => printed.push(row),
		});

		expect(drawn).toEqual([batch[1], batch[2]]);
		expect(transport.links[1].jobs).toHaveLength(2);
		expect(printed).toEqual([1, 2]);
		expect(service.lastPrint).toEqual(batch);
	});
});

describe('a failure before the numbers are in', () => {
	it('waits for the reservation, so the toast names the numbers and offers Reprint last', async () => {
		const { service } = setup({ connectError: new Error('Failed to open port') });
		let reserved!: (pairs: TagPair[]) => void;
		const reservation = new Promise<TagPair[]>((resolve) => (reserved = resolve));

		const printing = service.print(reservation).catch((e) => e);
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(uiStore.toasts).toHaveLength(0);
		reserved([[1281, 1282]]);
		const error = await printing;

		expect(error).toBeInstanceOf(TagPrintError);
		expect(error.pairs).toEqual([[1281, 1282]]);
		expect(service.lastPrint).toEqual([[1281, 1282]]);
		const toast = uiStore.toasts.at(-1)!;
		expect(toast.message).toMatch(/001-281 and 001-282/);
		expect(toast.action?.label).toBe('Reprint last');
	});
});

describe('a dismissed picker', () => {
	it('is no print attempt: no toast, and the last print stays', async () => {
		const { service } = setup();
		await service.print([[1000, 1001]]);
		uiStore.clearAllToasts();
		const dismissed = setup({ connectError: new PickerDismissedError() }).service;

		const error = await dismissed.print([[1281, 1282]]).catch((e) => e);

		expect(error).toBeInstanceOf(TagPrintError);
		expect(error.failure).toBe('dismissed');
		expect(uiStore.toasts).toHaveLength(0);
		expect(dismissed.lastPrint).toEqual([[1000, 1001]]);
	});
});

describe('the failure toast of a print with its own retry', () => {
	it('runs that retry with the same numbers instead of Reprint last', async () => {
		const { service } = setup({ connectError: new Error('Failed to open port') });
		const retried: TagPair[][] = [];

		await service.print([[1281, 1282]], { retry: (pairs) => retried.push(pairs) }).catch(() => {});
		const toast = uiStore.toasts.at(-1)!;
		expect(toast.action?.label).toBe('Reprint last');
		if (toast.action && 'run' in toast.action) toast.action.run();

		expect(retried).toEqual([[[1281, 1282]]]);
	});
});

describe('rememberLastPrint', () => {
	it('replaces the last print, and clears it when nothing printed', () => {
		const { service } = setup();

		service.rememberLastPrint([[1281, 1282]]);
		expect(service.lastPrint).toEqual([[1281, 1282]]);
		expect(setup().service.lastPrint).toEqual([[1281, 1282]]);

		service.rememberLastPrint([]);
		expect(service.lastPrint).toBeNull();
		expect(setup().service.lastPrint).toBeNull();
	});
});

describe('describeTags', () => {
	it('names a run as a range, a pair with "and", and anything else as a list', () => {
		expect(describeTags(batch)).toBe('001-281 to 001-286');
		expect(describeTags([[1281, 1282]])).toBe('001-281 and 001-282');
		expect(describeTags([[42, 1282]])).toBe('000-042 and 001-282');
		expect(
			describeTags([
				[42, 1282],
				[1283, 1284],
			])
		).toBe('000-042, 001-282, 001-283, 001-284');
	});
});
