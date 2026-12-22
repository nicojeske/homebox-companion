import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/items', () => ({
	items: { get: vi.fn(), update: vi.fn(), returned: vi.fn(), lend: vi.fn(), undoState: vi.fn() },
}));
vi.mock('$lib/api/settings', () => ({ customFields: { list: vi.fn() } }));
vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: { get: vi.fn(), setNextTagNumber: vi.fn(), reserve: vi.fn() },
}));

import { items as itemsApi } from '$lib/api/items';
import { customFields } from '$lib/api/settings';
import { ApiError } from '$lib/api/client';
import { printer, type PrinterState } from '$lib/api/printer';
import { Bitmap } from '$lib/printer/bitmap';
import { fakePrinterTransport, type FakePrinterOptions } from '$lib/printer/fakeLink';
import { PickerDismissedError } from '$lib/printer/link';
import { itemWriteSignal } from '$lib/services/itemWriteSignal.svelte';
import { uiStore } from '$lib/stores/ui.svelte';
import { ItemDetailWorkflow } from './item-detail.svelte';
import { PrinterDeviceService } from './printerDevice.svelte';
import { PrinterSettingsService } from './printerSettings.svelte';
import { TagPrintService, type TagPair } from './tagPrint.svelte';

const recent = vi.hoisted(() => ({ recordRecentTags: vi.fn() }));
vi.mock('$lib/utils/recentTags', () => recent);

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

	it('tells the screens the item was written (Cleanup counts, the list)', async () => {
		const workflow = await setup();
		const bump = vi.spyOn(itemWriteSignal, 'bump');

		await workflow.printTag();

		expect(bump).toHaveBeenCalled();
		bump.mockRestore();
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

describe('Move tag here while the asset ID edit is open', () => {
	it('reloads the item and closes the edit, so the tag row shows what Homebox now holds', async () => {
		const workflow = await setup({}, '000-011');
		workflow.openRow('assetId');
		vi.mocked(itemsApi.get).mockResolvedValue(item('000-005') as never);

		await workflow.assetIdMoved();

		expect(workflow.item?.assetId).toBe('000-005');
		expect(workflow.openRowKey).toBeNull();
	});
});

describe('inline rows', () => {
	function detail(fields: Record<string, unknown> = {}) {
		return {
			...item(null),
			quantity: 1,
			manufacturer: 'Makita',
			modelNumber: null,
			fields: [{ name: 'Warranty', type: 'text', textValue: '2 years' }],
			tags: [],
			...fields,
		};
	}

	async function loaded() {
		vi.mocked(itemsApi.get).mockResolvedValue(detail() as never);
		const workflow = new ItemDetailWorkflow();
		await workflow.load('i1');
		return workflow;
	}

	it('counts the Tags put on the item as recent once they are saved', async () => {
		recent.recordRecentTags.mockClear();
		vi.mocked(itemsApi.get).mockResolvedValue(
			detail({ tags: [{ id: 't1', name: 'Tools' }] }) as never
		);
		const workflow = new ItemDetailWorkflow();
		await workflow.load('i1');

		vi.mocked(itemsApi.update).mockRejectedValueOnce(new Error('down'));
		await workflow.saveTags(['t1', 't2']);
		expect(recent.recordRecentTags).not.toHaveBeenCalled();

		await workflow.saveTags(['t1', 't2']);
		expect(recent.recordRecentTags).toHaveBeenCalledWith([{ id: 't2', name: '' }]);
	});

	it('keeps one row open at a time', async () => {
		const workflow = await loaded();

		workflow.openRow('manufacturer');
		workflow.openRow('field:Warranty');

		expect(workflow.openRowKey).toBe('field:Warranty');
	});

	it('saves a row through the update path, reloads the item and closes the row', async () => {
		const workflow = await loaded();
		workflow.openRow('modelNumber');
		vi.mocked(itemsApi.get).mockResolvedValue(detail({ modelNumber: 'DTD153Z' }) as never);

		expect(await workflow.saveRow('modelNumber', 'DTD153Z')).toBe(true);

		expect(itemsApi.update).toHaveBeenCalledWith('i1', { modelNumber: 'DTD153Z' });
		expect(workflow.item?.modelNumber).toBe('DTD153Z');
		expect(workflow.openRowKey).toBeNull();
	});

	it('closes an unchanged row without writing', async () => {
		const workflow = await loaded();
		workflow.openRow('manufacturer');

		expect(await workflow.saveRow('manufacturer', 'Makita')).toBe(true);

		expect(itemsApi.update).not.toHaveBeenCalled();
		expect(workflow.openRowKey).toBeNull();
	});

	it('refuses an invalid value on the row, writing nothing', async () => {
		const workflow = await loaded();
		workflow.openRow('field:Barcode');

		expect(await workflow.saveRow('field:Barcode', '12345')).toBe(false);

		expect(itemsApi.update).not.toHaveBeenCalled();
		expect(workflow.openRowKey).toBe('field:Barcode');
		expect(workflow.rowError).toMatch(/not a product barcode/i);
	});

	it('tells the screens about a saved row (Cleanup counts and its list, the Needs a look block)', async () => {
		const workflow = await loaded();
		workflow.openRow('name');
		const before = itemWriteSignal.version;

		await workflow.saveRow('name', 'USB-C cable');
		expect(itemWriteSignal.version).toBe(before + 1);

		// An unchanged name writes nothing and tells nobody.
		workflow.openRow('name');
		await workflow.saveRow('name', 'Drill');
		expect(itemWriteSignal.version).toBe(before + 1);
	});

	it('shows the server refusal on the row and keeps it open', async () => {
		const workflow = await loaded();
		workflow.openRow('assetId');
		vi.mocked(itemsApi.update).mockRejectedValue(new ApiError(422, '001-044 is on Hammer'));

		expect(await workflow.saveRow('assetId', '001-044')).toBe(false);

		expect(workflow.rowError).toBe('001-044 is on Hammer');
		expect(workflow.openRowKey).toBe('assetId');
	});

	it('names a failed save on the row', async () => {
		const workflow = await loaded();
		workflow.openRow('manufacturer');
		vi.mocked(itemsApi.update).mockRejectedValue(new Error('network down'));

		expect(await workflow.saveRow('manufacturer', 'Bosch')).toBe(false);

		expect(workflow.rowError).toBe('Could not save. Try again.');
	});

	it('clears the error when the row closes or another opens', async () => {
		const workflow = await loaded();
		workflow.openRow('quantity');
		await workflow.saveRow('quantity', 'many');
		expect(workflow.rowError).not.toBeNull();

		workflow.openRow('manufacturer');
		expect(workflow.rowError).toBeNull();
	});
});

describe('Returned', () => {
	const LOAN = {
		lentTo: 'Jonas',
		lentSince: '2026-11-12',
		dueBack: '2026-12-01',
		overdue: true,
		dueToday: false,
		daysOverdue: 18,
	};
	const lent = { ...item(null), state: { status: 'lent', loan: LOAN } };
	const home = { ...item(null), state: { status: 'home', loan: null } };
	const RESULT = {
		message: 'Returned',
		undo: {
			before: { fields: { 'Lent to': 'Jonas' }, entity: {} },
			after: { fields: {}, entity: {} },
		},
		state: home.state,
	};

	async function loaded() {
		vi.mocked(itemsApi.get).mockResolvedValue(lent as never);
		const workflow = new ItemDetailWorkflow();
		await workflow.load('i1');
		return workflow;
	}

	it('ends the loan, reloads the item and toasts Returned with an Undo that puts it back', async () => {
		const workflow = await loaded();
		vi.mocked(itemsApi.returned).mockResolvedValue(RESULT as never);
		vi.mocked(itemsApi.get).mockResolvedValue(home as never);

		expect(await workflow.returned()).toBe(true);

		expect(itemsApi.returned).toHaveBeenCalledWith('i1');
		expect(workflow.item?.state.status).toBe('home');
		const toast = uiStore.toasts.at(-1);
		expect(toast?.message).toBe('Returned');
		expect(toast?.action?.label).toBe('Undo');

		vi.mocked(itemsApi.undoState).mockResolvedValue({ ...RESULT, message: 'Undone' } as never);
		vi.mocked(itemsApi.get).mockResolvedValue(lent as never);
		if (toast?.action && 'run' in toast.action) toast.action.run();
		await vi.waitFor(() => expect(workflow.item?.state.status).toBe('lent'));
		expect(itemsApi.undoState).toHaveBeenCalledWith('i1', RESULT.undo);
	});

	it("takes the change's Undo toast away when the page moves on to another item", async () => {
		const workflow = await loaded();
		vi.mocked(itemsApi.returned).mockResolvedValue(RESULT as never);
		vi.mocked(itemsApi.get).mockResolvedValue(home as never);
		await workflow.returned();
		const toast = uiStore.toasts.at(-1)!;
		const shown = () => uiStore.toasts.some((t) => t.id === toast.id && !t.exiting);

		await workflow.load('i1');
		expect(shown()).toBe(true);

		vi.mocked(itemsApi.get).mockResolvedValue({ ...home, id: 'i2' } as never);
		await workflow.load('i2');
		expect(shown()).toBe(false);
	});

	it("toasts the server's words when the change is refused, and stays as it was", async () => {
		const workflow = await loaded();
		vi.mocked(itemsApi.returned).mockRejectedValue(new ApiError(409, 'Drill is not lent out'));

		expect(await workflow.returned()).toBe(false);

		expect(uiStore.toasts.at(-1)?.message).toBe('Drill is not lent out');
		expect(workflow.item?.state.status).toBe('lent');
		expect(workflow.stateChanging).toBe(false);
	});
});

describe('Lend', () => {
	const home = { ...item(null), state: { status: 'home', loan: null } };
	const INPUT = { borrower: 'Jonas', lentSince: '2026-12-21', dueBack: null };

	async function loaded() {
		vi.mocked(itemsApi.get).mockResolvedValue(home as never);
		const workflow = new ItemDetailWorkflow();
		await workflow.load('i1');
		return workflow;
	}

	it('lends through the state service and toasts the change with Undo', async () => {
		const workflow = await loaded();
		vi.mocked(itemsApi.lend).mockResolvedValue({
			message: 'Lent to Jonas',
			undo: { before: { fields: {}, entity: {} }, after: { fields: {}, entity: {} } },
			state: home.state,
		} as never);

		expect(await workflow.lend(INPUT)).toBe(true);

		expect(itemsApi.lend).toHaveBeenCalledWith('i1', INPUT);
		expect(uiStore.toasts.at(-1)?.message).toBe('Lent to Jonas');
	});

	it("hands the server's refusal back for the sheet to show, without a toast", async () => {
		const workflow = await loaded();
		const toasts = uiStore.toasts.length;
		vi.mocked(itemsApi.lend).mockRejectedValue(new ApiError(422, 'Who is it lent to?'));

		expect(await workflow.lend(INPUT)).toBe('Who is it lent to?');
		expect(uiStore.toasts.length).toBe(toasts);
	});

	it('names any other failure in plain words', async () => {
		const workflow = await loaded();
		vi.mocked(itemsApi.lend).mockRejectedValue(new ApiError(502, 'Bad gateway'));

		expect(await workflow.lend(INPUT)).toBe('Could not lend it. Try again.');
	});
});
