import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	upload: vi.fn(),
	fill: vi.fn(),
	refresh: vi.fn(),
	config: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({ items: { get: mocks.get, uploadAttachment: mocks.upload } }));
vi.mock('$lib/api/itemFill', () => ({ itemFill: { fromPhotos: mocks.fill } }));
vi.mock('$lib/api/settings', () => ({
	customFields: { list: vi.fn().mockResolvedValue([]) },
	getConfig: mocks.config,
}));
vi.mock('$lib/services/itemStateChange', () => ({
	changeItemState: vi.fn(),
	refreshAfterItemWrite: mocks.refresh,
}));

import { ItemDetailWorkflow } from './item-detail.svelte';

const PHOTO = { id: 'p1', title: 'p1', type: 'photo', primary: true, mimeType: 'image/jpeg' };
const base = { id: 'i1', name: 'Kabel', tags: [], fields: [], assetId: null };
const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' });

async function open(attachments: unknown[]) {
	mocks.get.mockResolvedValue({ ...base, attachments });
	const workflow = new ItemDetailWorkflow({} as never, {} as never);
	await workflow.load('i1');
	return workflow;
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.upload.mockResolvedValue({});
	mocks.config.mockResolvedValue({ llm_configured: true });
	mocks.fill.mockResolvedValue({
		suggestions: { tags: [], description: 'A cable' },
		replacements: { name: 'USB-C Kabel 2m' },
	});
});

describe('the first photo of an item without photos (No photo fix)', () => {
	it('uploads it, tells the app the item changed, then runs the Photo fix inside the block', async () => {
		const workflow = await open([]);
		mocks.get.mockResolvedValue({ ...base, attachments: [PHOTO] });

		expect(await workflow.addPhotos([file], { photoFix: true })).toBe(true);

		expect(mocks.upload).toHaveBeenCalledWith('i1', file);
		expect(mocks.refresh).toHaveBeenCalledTimes(1);
		await vi.waitFor(() => expect(workflow.fillStatus).toBe('done'));
		expect(mocks.fill).toHaveBeenCalledTimes(1);
		expect(workflow.fillInBlock).toBe(true);
		expect(workflow.fillReplacements).toEqual({ name: 'USB-C Kabel 2m' });
		expect(workflow.fillRows).toEqual({ description: 'A cable' });
	});

	it('counts the upload even when the Photo fix finds nothing', async () => {
		const workflow = await open([]);
		mocks.get.mockResolvedValue({ ...base, attachments: [PHOTO] });
		mocks.fill.mockResolvedValue({ suggestions: { tags: [] }, replacements: {} });

		expect(await workflow.addPhotos([file], { photoFix: true })).toBe(true);

		await vi.waitFor(() => expect(workflow.fillEmpty).toBe(true));
		expect(mocks.refresh).toHaveBeenCalledTimes(1);
	});

	it('does not run the Photo fix when an item already has photos, or when AI is not set up', async () => {
		const withPhoto = await open([PHOTO]);
		await withPhoto.addPhotos([file], { photoFix: true });
		expect(mocks.fill).not.toHaveBeenCalled();

		mocks.config.mockResolvedValue({ llm_configured: false });
		const noAi = await open([]);
		await noAi.checkAi();
		await noAi.addPhotos([file], { photoFix: true });
		expect(mocks.fill).not.toHaveBeenCalled();
		expect(mocks.refresh).toHaveBeenCalledTimes(2);
	});

	it('does not read a first photo on its own (strip, drop, paste): only the fixes ask for it', async () => {
		const workflow = await open([]);
		mocks.get.mockResolvedValue({ ...base, attachments: [PHOTO] });

		expect(await workflow.addPhotos([file])).toBe(true);

		expect(mocks.upload).toHaveBeenCalledWith('i1', file);
		expect(mocks.fill).not.toHaveBeenCalled();
		expect(workflow.fillStatus).toBe('idle');
	});

	it('does not refresh or fix when the upload fails', async () => {
		const workflow = await open([]);
		mocks.upload.mockRejectedValue(new Error('boom'));

		expect(await workflow.addPhotos([file])).toBe(false);

		expect(mocks.refresh).not.toHaveBeenCalled();
		expect(mocks.fill).not.toHaveBeenCalled();
	});
});

describe('Suggest from photos in the block', () => {
	it('marks the run as the block’s own', async () => {
		const workflow = await open([PHOTO]);
		await workflow.runFill(1, true);
		expect(workflow.fillInBlock).toBe(true);
		await workflow.runFill(1);
		expect(workflow.fillInBlock).toBe(false);
	});
});
