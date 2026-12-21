import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn(), uploadAttachment: vi.fn() }));
vi.mock('$lib/api/items', () => ({
	items: { get: mocks.get, uploadAttachment: mocks.uploadAttachment },
}));
vi.mock('$lib/api/settings', () => ({ customFields: { list: vi.fn().mockResolvedValue([]) } }));

import { ApiError } from '$lib/api/client';
import { ItemDetailWorkflow } from './item-detail.svelte';

const photo = (id: string, primary = false) => ({
	id,
	title: `${id}.jpg`,
	type: 'photo',
	primary,
	mimeType: 'image/jpeg',
	createdAt: null,
});

function item(attachments: ReturnType<typeof photo>[]) {
	return { id: 'i1', name: 'Drill', assetId: null, attachments };
}

const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

describe('adding photos on the item page', () => {
	let workflow: ItemDetailWorkflow;

	beforeEach(async () => {
		mocks.get.mockReset().mockResolvedValue(item([photo('p1', true)]));
		mocks.uploadAttachment.mockReset().mockResolvedValue({});
		workflow = new ItemDetailWorkflow();
		await workflow.load('i1');
	});

	it('uploads each image and reloads the item so the new photos show', async () => {
		mocks.get
			.mockResolvedValueOnce(item([photo('p1', true), photo('p2')]))
			.mockResolvedValueOnce(item([photo('p1', true), photo('p2'), photo('p3')]));

		const added = await workflow.addPhotos([jpeg('a.jpg'), jpeg('b.jpg')]);

		expect(added).toBe(true);
		expect(mocks.uploadAttachment.mock.calls.map(([id, file]) => [id, file.name])).toEqual([
			['i1', 'a.jpg'],
			['i1', 'b.jpg'],
		]);
		expect(workflow.item?.attachments.map((a) => a.id)).toEqual(['p1', 'p2', 'p3']);
		expect(workflow.photoError).toBeNull();
		expect(workflow.photosUploading).toBe(false);
	});

	it("shows the server's reason when it refuses a photo, and stops there", async () => {
		mocks.uploadAttachment.mockRejectedValueOnce(
			new ApiError(413, 'File too large. Maximum size is 20MB')
		);

		const added = await workflow.addPhotos([jpeg('huge.jpg'), jpeg('b.jpg')]);

		expect(added).toBe(false);
		expect(mocks.uploadAttachment).toHaveBeenCalledTimes(1);
		expect(workflow.photoError).toBe('File too large. Maximum size is 20MB');
	});

	it('uploads nothing when none of the files is an image', async () => {
		const added = await workflow.addPhotos([
			new File(['x'], 'manual.pdf', { type: 'application/pdf' }),
		]);

		expect(added).toBe(false);
		expect(mocks.uploadAttachment).not.toHaveBeenCalled();
		expect(workflow.photoError).toBe('Only photos can be added.');
	});

	it('clears the last error when the next photo goes up', async () => {
		mocks.uploadAttachment.mockRejectedValueOnce(new ApiError(502, 'Bad gateway'));
		await workflow.addPhotos([jpeg('a.jpg')]);
		expect(workflow.photoError).toBe('Could not add the photo. Try again.');

		await workflow.addPhotos([jpeg('a.jpg')]);
		expect(workflow.photoError).toBeNull();
	});
});
