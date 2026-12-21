import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/items', () => ({ items: { get: vi.fn(), update: vi.fn() } }));
vi.mock('$lib/api/settings', () => ({ customFields: { list: vi.fn() } }));
vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: { get: vi.fn(), setNextTagNumber: vi.fn(), reserve: vi.fn() },
}));

import { items as itemsApi } from '$lib/api/items';
import { customFields } from '$lib/api/settings';
import { printer, type PrinterState } from '$lib/api/printer';
import { Bitmap } from '$lib/printer/bitmap';
import { fakePrinterTransport, type FakePrinterOptions } from '$lib/printer/fakeLink';
import { PickerDismissedError } from '$lib/printer/link';
import { uiStore } from '$lib/stores/ui.svelte';
import { ItemDetailWorkflow } from './item-detail.svelte';
import { PrinterDeviceService } from './printerDevice.svelte';
import { PrinterSettingsService } from './printerSettings.svelte';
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

let order: string[];
let drawn: TagPair[];

function item(assetId: string | null) {
	return { id: 'i1', name: 'Drill', assetId, attachments: [] };
}

async function setup(
	link: FakePrinterOptions | ((linkIndex: number) => FakePrinterOptions) = {},
	assetId: string | null = null
) {
	const settings = new PrinterSettingsService({ printingAvailable: true });
	await settings.load();
	const device = new PrinterDeviceService(
		{
			storage: null,
			transport: fakePrinterTransport(link),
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
	const original = device.print.bind(device);
	device.print = async (...args) => {
		const outcome = await original(...args);
		order.push('printed');
		return outcome;
	};
	vi.mocked(itemsApi.get).mockResolvedValue(item(assetId) as never);
	const workflow = new ItemDetailWorkflow(tagPrint, settings);
	await workflow.load('i1');
	return workflow;
}

beforeEach(() => {
	vi.clearAllMocks();
	uiStore.clearAllToasts();
	order = [];
	drawn = [];
	vi.mocked(customFields.list).mockResolvedValue([]);
	vi.mocked(printer.get).mockResolvedValue(serverState);
	vi.mocked(printer.reserve).mockImplementation(async (count) => ({
		numbers: Array.from({ length: count }, (_, i) => 1281 + i),
		state: { ...serverState, next_tag_number: 1281 + count, reserve_from: 1281 + count },
	}));
	vi.mocked(itemsApi.update).mockImplementation(async () => {
		order.push('written');
		return {};
	});
});

describe('Print tag on an untagged item', () => {
	it('reserves two, prints the pair, then writes the first number to the item', async () => {
		const workflow = await setup();
		expect(workflow.isTagged).toBe(false);

		expect(await workflow.printTag()).toBe(true);

		expect(printer.reserve).toHaveBeenCalledWith(2);
		expect(drawn).toEqual([[1281, 1282]]);
		expect(itemsApi.update).toHaveBeenCalledWith('i1', { assetId: '001-281' });
		expect(order).toEqual(['printed', 'written']);
		const toast = uiStore.toasts.at(-1);
		expect(toast?.message).toBe('Printed 001-281 for this item ·\u00a0spare\u00a0001-282');
		expect(toast?.action?.label).toBe('Reprint last');
	});

	it('writes nothing when the print fails and the failure names the numbers', async () => {
		const workflow = await setup({ writeErrorAtJob: 0 });

		expect(await workflow.printTag()).toBe(false);

		expect(itemsApi.update).not.toHaveBeenCalled();
		const toast = uiStore.toasts.at(-1);
		expect(toast?.type).toBe('error');
		expect(toast?.message).toContain('001-281 and 001-282');
		expect(toast?.action?.label).toBe('Reprint last');
	});
});

describe('after Print tag', () => {
	it('a failed reload after a good write still says the number is on the item', async () => {
		const workflow = await setup();
		vi.mocked(itemsApi.get).mockRejectedValue(new Error('Network down'));

		expect(await workflow.printTag()).toBe(true);

		const toast = uiStore.toasts.at(-1);
		expect(toast?.type).toBe('success');
		expect(toast?.message).toBe('Printed 001-281 for this item ·\u00a0spare\u00a0001-282');
	});

	it("the failure toast's Reprint last retries this item's print and then writes its number", async () => {
		const workflow = await setup((n) => (n === 0 ? { writeErrorAtJob: 0 } : {}));
		await workflow.printTag();
		drawn = [];
		const toast = uiStore.toasts.at(-1)!;
		expect(toast.action?.label).toBe('Reprint last');

		if (toast.action && 'run' in toast.action) toast.action.run();

		await vi.waitFor(() =>
			expect(itemsApi.update).toHaveBeenCalledWith('i1', { assetId: '001-281' })
		);
		expect(drawn).toEqual([[1281, 1282]]);
		expect(printer.reserve).toHaveBeenCalledTimes(1);
		expect(uiStore.toasts.at(-1)?.message).toBe(
			'Printed 001-281 for this item ·\u00a0spare\u00a0001-282'
		);
	});

	it('a dismissed picker is no failure: no toast, nothing written', async () => {
		const workflow = await setup({ connectError: new PickerDismissedError() });

		expect(await workflow.printTag()).toBe(false);

		expect(uiStore.toasts).toHaveLength(0);
		expect(itemsApi.update).not.toHaveBeenCalled();
	});
});

describe('Reprint tag on a tagged item', () => {
	it('reserves one number, prints own beside it and writes nothing', async () => {
		const workflow = await setup({}, '001-100');
		expect(workflow.isTagged).toBe(true);

		expect(await workflow.printTag()).toBe(true);

		expect(printer.reserve).toHaveBeenCalledWith(1);
		expect(drawn).toEqual([[1100, 1281]]);
		expect(itemsApi.update).not.toHaveBeenCalled();
	});

	it('treats an automatic-zone Asset ID as untagged', async () => {
		const workflow = await setup({}, '999-001');
		expect(workflow.isTagged).toBe(false);
		await workflow.printTag();
		expect(printer.reserve).toHaveBeenCalledWith(2);
	});
});

describe('Move tag here while editing', () => {
	it('reloads the item, so the page (and Cancel) shows the tag Homebox now holds', async () => {
		const workflow = await setup({}, '000-011');
		workflow.startEdit();
		vi.mocked(itemsApi.get).mockResolvedValue(item('000-005') as never);

		await workflow.assetIdMoved();

		expect(workflow.item?.assetId).toBe('000-005');
		expect(workflow.mode).toBe('edit');
	});
});
