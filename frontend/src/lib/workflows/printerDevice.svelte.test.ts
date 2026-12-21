import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: { get: vi.fn(), setNextTagNumber: vi.fn(), reserve: vi.fn() },
}));

import { printer, type PrinterState } from '$lib/api/printer';
import { Bitmap } from '$lib/printer/bitmap';
import { fakePrinterTransport, type FakePrinterOptions } from '$lib/printer/fakeLink';
import type { RollGeometry } from '$lib/printer/rollGeometry';
import {
	PrinterDeviceService,
	PRINTER_STORAGE_KEY,
	type PrinterDeviceEnv,
} from './printerDevice.svelte';
import { PrinterSettingsService } from './printerSettings.svelte';

const roll = { x_offset: 50, gap: 20, row_height: 75, density: 9, speed: 2 };
const serverState: PrinterState = {
	next_tag_number: 1281,
	is_set: true,
	hint: 1281,
	running_low: false,
	reserve_from: 1281,
	ceiling_warning: false,
	highest_asset_id: 999_234,
	roll,
};

function memoryStorage(initial: Record<string, string> = {}) {
	const store = new Map(Object.entries(initial));
	return {
		store,
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => void store.set(k, v),
		removeItem: (k: string) => void store.delete(k),
	};
}

let settings: PrinterSettingsService;
let storage: ReturnType<typeof memoryStorage>;
let rendered: RollGeometry[];
let ruled: RollGeometry[];

beforeEach(async () => {
	vi.clearAllMocks();
	vi.mocked(printer.get).mockResolvedValue(serverState);
	settings = new PrinterSettingsService({ printingAvailable: true });
	await settings.load();
	storage = memoryStorage();
	rendered = [];
	ruled = [];
});

function device(
	opts: { link?: FakePrinterOptions; picked?: string | null; env?: Partial<PrinterDeviceEnv> } = {}
) {
	const transport = fakePrinterTransport(
		opts.link ?? {},
		opts.picked === undefined ? 'M110' : opts.picked
	);
	const service = new PrinterDeviceService(
		{
			storage,
			transport,
			renderTestRow: async (geometry) => {
				rendered.push(geometry);
				return new Bitmap(384, geometry.height);
			},
			renderRulerRow: async (geometry) => {
				ruled.push(geometry);
				return new Bitmap(384, geometry.height);
			},
			doneTimeoutMs: 30,
			batteryTimeoutMs: 30,
			...opts.env,
		},
		settings
	);
	return { service, transport };
}

describe('printer setup, per browser', () => {
	it('starts with no printer set up', () => {
		const { service } = device();

		expect(service.paired).toBeNull();
		expect(service.transportLabel).toBe('Web Serial');
	});

	it('Set up opens the picker and remembers the printer in this browser', async () => {
		const { service, transport } = device();

		await service.setUp();

		expect(transport.pickCount).toBe(1);
		expect(service.paired).toEqual({ name: 'M110', transport: 'web-serial' });
		expect(device().service.paired).toEqual({ name: 'M110', transport: 'web-serial' });
	});

	it('a dismissed picker leaves things as they were, without an error', async () => {
		const { service } = device({ picked: null });

		await service.setUp();

		expect(service.paired).toBeNull();
		expect(service.error).toBeNull();
	});

	it('Forget drops the printer and its battery reading from this browser', async () => {
		const { service, transport } = device({ link: { battery: 64 } });
		await service.setUp();
		await service.testPrint();

		await service.forget();

		expect(transport.forgetCount).toBe(1);
		expect(service.paired).toBeNull();
		expect(service.battery).toBeNull();
		expect(device().service.paired).toBeNull();
	});

	it('a printer set up over another transport is not set up over this one', () => {
		// E.g. set up over Web Bluetooth, then Chrome gained Web Serial: its port was never chosen.
		storage.setItem(
			PRINTER_STORAGE_KEY,
			JSON.stringify({ paired: { name: 'Q199E', transport: 'web-bluetooth' }, battery: null })
		);

		expect(device().service.paired).toBeNull();
	});

	it('has no transport label in a browser that cannot print', () => {
		const { service } = device({ env: { transport: null } });

		expect(service.transportLabel).toBeNull();
	});
});

describe('Test print', () => {
	it('prints one row drawn with the roll settings and closes the link', async () => {
		const { service, transport } = device();
		await service.setUp();

		await service.testPrint();

		expect(rendered).toEqual([{ offset: 50, gap: 20, height: 75 }]);
		const [link] = transport.links;
		expect(link.jobs).toHaveLength(1);
		expect(Array.from(link.jobs[0].speed)).toEqual([0x1b, 0x4e, 0x0d, 2]);
		expect(Array.from(link.jobs[0].density)).toEqual([0x1b, 0x4e, 0x04, 9]);
		expect(link.isOpen).toBe(false);
		expect(service.error).toBeNull();
		expect(service.busy).toBeNull();
	});

	it('leaves the Next tag number alone', async () => {
		const { service } = device();

		await service.testPrint();

		expect(printer.reserve).not.toHaveBeenCalled();
		expect(printer.setNextTagNumber).not.toHaveBeenCalled();
		expect(settings.state?.next_tag_number).toBe(1281);
	});

	it('keeps the battery reading from after the print, in this browser', async () => {
		const { service } = device({ link: { battery: 82 } });

		await service.testPrint();

		expect(service.battery?.percent).toBe(82);
		expect(device().service.battery?.percent).toBe(82);
	});

	it('remembers the printer chosen in the picker on a first print', async () => {
		const { service } = device();

		await service.testPrint();

		expect(service.paired).toEqual({ name: 'M110', transport: 'web-serial' });
	});

	it('ends with a clear error when the printer does not confirm the row', async () => {
		const { service, transport } = device({ link: { replies: ['silent'] } });

		await service.testPrint();

		expect(service.error).toMatch(/didn't confirm row 1/);
		expect(transport.links[0].isOpen).toBe(false);
		expect(service.busy).toBeNull();
	});

	it('ends with a clear error when the printer cannot be reached', async () => {
		const { service } = device({
			link: { connectError: new Error('Failed to open serial port.') },
		});

		await service.testPrint();

		expect(service.error).toMatch(/Couldn't connect to the printer/);
	});

	it('ignores a second press while printing, and says it printed nothing', async () => {
		const { service, transport } = device();

		const sent = await Promise.all([service.testPrint(), service.testPrint()]);

		expect(transport.links).toHaveLength(1);
		expect(sent).toEqual([true, false]);
	});

	it('says whether the row went out', async () => {
		expect(await device().service.testPrint()).toBe(true);
		expect(await device({ link: { replies: ['silent'] } }).service.testPrint()).toBe(false);
		expect(await device({ link: { replies: ['silent'] } }).service.rulerPrint()).toBe(false);
	});
});

describe('Ruler print', () => {
	it('prints one ruler row with the roll settings and no tag', async () => {
		const { service, transport } = device();
		await service.setUp();

		await service.rulerPrint();

		expect(ruled).toEqual([{ offset: 50, gap: 20, height: 75 }]);
		expect(rendered).toEqual([]);
		expect(transport.links[0].jobs).toHaveLength(1);
		expect(service.error).toBeNull();
	});

	it('never reserves a number or moves the Next tag number, even while it is unset', async () => {
		vi.mocked(printer.get).mockResolvedValue({
			...serverState,
			next_tag_number: null,
			is_set: false,
		});
		await settings.load();
		const { service } = device();

		await service.rulerPrint();

		expect(printer.reserve).not.toHaveBeenCalled();
		expect(printer.setNextTagNumber).not.toHaveBeenCalled();
		expect(settings.state?.next_tag_number).toBeNull();
	});

	it('uses the x-offset saved last', async () => {
		const { service } = device();
		settings.state = { ...serverState, roll: { ...serverState.roll, x_offset: 40 } };

		await service.rulerPrint();

		expect(ruled[0].offset).toBe(40);
	});

	it('ends with a clear error when the printer cannot be reached', async () => {
		const { service } = device({
			link: { connectError: new Error('Failed to open serial port.') },
		});

		await service.rulerPrint();

		expect(service.error).toMatch(/Couldn't connect to the printer/);
	});
});

describe('stored state', () => {
	it('ignores a broken stored value', () => {
		storage.store.set(PRINTER_STORAGE_KEY, '{not json');

		expect(device().service.paired).toBeNull();
	});
});
