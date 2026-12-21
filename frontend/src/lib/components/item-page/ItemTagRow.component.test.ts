import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	update: vi.fn(),
	list: vi.fn(),
	checkAssetId: vi.fn(),
	openCamera: vi.fn(),
	touch: true,
	tasks: [] as Array<{
		label: string;
		target?: string;
		onCode: (code: unknown, raw: string) => unknown;
	}>,
}));
vi.mock('$lib/api/items', () => ({
	items: { get: mocks.get, update: mocks.update, checkAssetId: mocks.checkAssetId },
}));
vi.mock('$lib/api/settings', () => ({ customFields: { list: mocks.list } }));
vi.mock('$lib/scan/scanRouter.svelte', () => ({
	scanRouter: {
		registerTask: (task: (typeof mocks.tasks)[number]) => {
			mocks.tasks.push(task);
			return () => {};
		},
	},
}));
vi.mock('$lib/scan/camera/cameraScan.svelte', () => ({ cameraScan: { open: mocks.openCamera } }));
vi.mock('$lib/stores/device.svelte', () => ({
	device: {
		get isTouch() {
			return mocks.touch;
		},
	},
}));
vi.mock('$lib/workflows/printerSettings.svelte', () => ({
	printerSettings: { printingAvailable: true, printDisabledReason: null },
}));

import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
import ItemTagRow from './ItemTagRow.svelte';

const base = {
	id: 'i1',
	name: 'Drill',
	description: null,
	quantity: 1,
	assetId: null as string | null,
	insured: false,
	archived: false,
	manufacturer: null,
	modelNumber: null,
	serialNumber: null,
	purchasePrice: 0,
	purchaseFrom: null,
	notes: null,
	parent: null,
	tags: [],
	fields: [],
	attachments: [],
	thumbnailId: null,
	path: [],
	createdAt: null,
	updatedAt: null,
};

async function renderRow(assetId: string | null) {
	mocks.get.mockResolvedValue({ ...base, assetId });
	await itemDetailWorkflow.load('i1');
	return render(ItemTagRow, { item: itemDetailWorkflow.item! });
}

describe('ItemTagRow', () => {
	beforeEach(() => {
		itemDetailWorkflow.reset();
		mocks.touch = true;
		mocks.tasks.length = 0;
		mocks.get.mockReset();
		mocks.update.mockReset().mockResolvedValue({});
		mocks.list.mockReset().mockResolvedValue([]);
		mocks.openCamera.mockReset();
		mocks.checkAssetId.mockReset().mockResolvedValue({ ok: true });
	});

	it('tagged: shows the number and Reprint tag, no scan-a-spare', async () => {
		await renderRow('001-044');
		expect(screen.getByText('001-044')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: /Reprint tag/ })).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: /scan a spare/ })).toBeNull();
	});

	it('not tagged: no Print tag (the Not tagged fix has it), "or scan a spare" on touch only', async () => {
		await renderRow(null);
		expect(screen.queryByRole('button', { name: /Print tag/ })).toBeNull();
		expect(screen.getByRole('button', { name: /or scan a spare/ })).toBeInTheDocument();
	});

	it('not tagged with its Not tagged problem dismissed: Print tag stays here', async () => {
		mocks.get.mockResolvedValue({ ...base, assetId: null });
		await itemDetailWorkflow.load('i1');
		render(ItemTagRow, { item: itemDetailWorkflow.item!, printWhenUntagged: true });
		expect(screen.getByRole('button', { name: /Print tag/ })).toBeInTheDocument();
	});

	it('not tagged on a mouse device: no scan affordance', async () => {
		mocks.touch = false;
		await renderRow(null);
		expect(screen.queryByRole('button', { name: /scan a spare/ })).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Add an asset ID' }));
		expect(screen.queryByRole('button', { name: 'Scan asset tag' })).toBeNull();
		expect(mocks.openCamera).not.toHaveBeenCalled();
	});

	it('"or scan a spare" opens the edit and the camera; a scan saves at once', async () => {
		await renderRow(null);
		await fireEvent.click(screen.getByRole('button', { name: /or scan a spare/ }));
		expect(mocks.openCamera).toHaveBeenCalledTimes(1);
		await mocks.tasks.at(-1)!.onCode({ kind: 'asset', assetId: '001-050' }, 'a1050');
		await waitFor(() =>
			expect(mocks.update).toHaveBeenCalledWith(
				'i1',
				expect.objectContaining({ assetId: '001-050' })
			)
		);
	});

	it('the open edit holds the scans as a field ("Editing: scans go to this field") and takes the typing', async () => {
		await renderRow(null);
		await fireEvent.click(screen.getByRole('button', { name: 'Add an asset ID' }));

		expect(mocks.tasks.at(-1)).toMatchObject({ label: 'Editing', target: 'field' });
		await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox')));
	});

	it('a held number scanned is not saved', async () => {
		mocks.checkAssetId.mockResolvedValue({
			ok: false,
			code: 'held',
			message: 'held',
			holder: { id: 'h1', name: 'Garage', isLocation: false },
		});
		await renderRow(null);
		await fireEvent.click(screen.getByRole('button', { name: 'Add an asset ID' }));
		await mocks.tasks.at(-1)!.onCode({ kind: 'asset', assetId: '001-044' }, 'a1044');
		expect(await screen.findByRole('button', { name: 'Move tag here' })).toBeInTheDocument();
		expect(mocks.update).not.toHaveBeenCalled();
	});
});
