import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	uploadAttachment: vi.fn(),
	deleteAttachment: vi.fn(),
	setPrimaryAttachment: vi.fn(),
	getAttachmentBlob: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({
	items: {
		get: mocks.get,
		uploadAttachment: mocks.uploadAttachment,
		deleteAttachment: mocks.deleteAttachment,
		setPrimaryAttachment: mocks.setPrimaryAttachment,
		getAttachmentBlob: mocks.getAttachmentBlob,
	},
}));
vi.mock('$lib/api/settings', () => ({ customFields: { list: vi.fn().mockResolvedValue([]) } }));

import { ApiError } from '$lib/api/client';
import { uiStore } from '$lib/stores/ui.svelte';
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

describe('deleting a photo on the item page', () => {
	let workflow: ItemDetailWorkflow;
	const manual = { ...photo('doc'), type: 'attachment', mimeType: 'application/pdf' };

	beforeEach(async () => {
		mocks.get
			.mockReset()
			.mockResolvedValue(item([photo('p1', true), manual, photo('p2'), photo('p3')]));
		mocks.deleteAttachment.mockReset().mockResolvedValue(undefined);
		mocks.setPrimaryAttachment.mockReset().mockResolvedValue({});
		workflow = new ItemDetailWorkflow();
		await workflow.load('i1');
	});

	it('makes the next photo primary when the primary one is deleted', async () => {
		mocks.get.mockResolvedValue(item([manual, photo('p2', true), photo('p3')]));

		expect(await workflow.deleteAttachment('p1')).toBe(true);

		expect(mocks.deleteAttachment).toHaveBeenCalledWith('i1', 'p1');
		expect(mocks.setPrimaryAttachment).toHaveBeenCalledWith('i1', 'p2', true);
		expect(workflow.item?.attachments.find((a) => a.primary)?.id).toBe('p2');
	});

	it('leaves the primary alone when another photo is deleted', async () => {
		expect(await workflow.deleteAttachment('p2')).toBe(true);

		expect(mocks.setPrimaryAttachment).not.toHaveBeenCalled();
	});
});

describe('replacing a photo with its edited copy (Crop & rotate)', () => {
	let workflow: ItemDetailWorkflow;
	let order: string[];
	const edited = () => jpeg('p1.jpg');

	beforeEach(async () => {
		order = [];
		mocks.get.mockReset().mockResolvedValue(item([photo('p1', true), photo('p2')]));
		mocks.uploadAttachment.mockReset().mockImplementation(async () => {
			order.push('upload');
			// Homebox now holds the copy as well: the next read lists it.
			mocks.get.mockResolvedValue(item([photo('p1', true), photo('p2'), photo('p9')]));
			return {};
		});
		mocks.setPrimaryAttachment.mockReset().mockImplementation(async (_i, id) => {
			order.push(`primary ${id}`);
			return {};
		});
		mocks.deleteAttachment.mockReset().mockImplementation(async (_i, id) => {
			order.push(`delete ${id}`);
			mocks.get.mockResolvedValue(item([photo('p9', true), photo('p2')]));
			return {};
		});
		uiStore.clearAllToasts();
		workflow = new ItemDetailWorkflow();
		await workflow.load('i1');
	});

	it('uploads the copy, makes it primary when the original was, then deletes the original', async () => {
		const copy = edited();

		expect(await workflow.replacePhoto('p1', copy)).toBe('p9');

		expect(mocks.uploadAttachment).toHaveBeenCalledWith('i1', copy);
		expect(order).toEqual(['upload', 'primary p9', 'delete p1']);
		expect(workflow.item?.attachments.map((a) => a.id)).toEqual(['p9', 'p2']);
		expect(workflow.photoReplacing).toBe(false);
	});

	it('leaves the primary alone when the original was not primary', async () => {
		mocks.deleteAttachment.mockImplementation(async (_i, id) => {
			order.push(`delete ${id}`);
			return {};
		});

		expect(await workflow.replacePhoto('p2', edited())).toBe('p9');

		expect(order).toEqual(['upload', 'delete p2']);
		expect(mocks.setPrimaryAttachment).not.toHaveBeenCalled();
	});

	it('keeps the original and says so when the upload fails', async () => {
		mocks.uploadAttachment.mockRejectedValue(new ApiError(502, 'Bad gateway'));

		expect(await workflow.replacePhoto('p1', edited())).toBeNull();

		expect(mocks.setPrimaryAttachment).not.toHaveBeenCalled();
		expect(mocks.deleteAttachment).not.toHaveBeenCalled();
		expect(workflow.item?.attachments.map((a) => a.id)).toEqual(['p1', 'p2']);
		expect(uiStore.toasts.at(-1)).toMatchObject({
			type: 'error',
			message: "Couldn't save the edited photo. The original is unchanged.",
		});
		expect(workflow.photoReplacing).toBe(false);
	});

	it('keeps both photos and says so when the delete fails after the upload', async () => {
		mocks.deleteAttachment.mockRejectedValue(new ApiError(502, 'Bad gateway'));

		expect(await workflow.replacePhoto('p1', edited())).toBe('p9');

		expect(order).toEqual(['upload', 'primary p9']);
		expect(workflow.item?.attachments.map((a) => a.id)).toEqual(['p1', 'p2', 'p9']);
		expect(uiStore.toasts.at(-1)).toMatchObject({
			type: 'error',
			message:
				"Saved the edited photo, but couldn't remove the original. Both are on the item now.",
		});
	});

	it('keeps both photos and names the step when the copy cannot be made primary', async () => {
		mocks.setPrimaryAttachment.mockRejectedValue(new ApiError(502, 'Bad gateway'));

		expect(await workflow.replacePhoto('p1', edited())).toBe('p9');

		expect(order).toEqual(['upload']);
		expect(mocks.deleteAttachment).not.toHaveBeenCalled();
		expect(workflow.item?.attachments.map((a) => a.id)).toEqual(['p1', 'p2', 'p9']);
		expect(uiStore.toasts.at(-1)).toMatchObject({
			type: 'error',
			message:
				"Saved the edited photo, but couldn't make it the primary photo. Both are on the item now.",
		});
	});

	it('runs one replace at a time', async () => {
		let finish: () => void = () => {};
		mocks.uploadAttachment.mockImplementationOnce(
			() => new Promise<unknown>((resolve) => (finish = () => resolve({})))
		);

		const first = workflow.replacePhoto('p1', edited());
		expect(workflow.photoReplacing).toBe(true);
		expect(await workflow.replacePhoto('p2', edited())).toBeNull();
		expect(mocks.uploadAttachment).toHaveBeenCalledTimes(1);

		finish();
		await first;
		expect(workflow.photoReplacing).toBe(false);
	});
});

describe('Crop & rotate on the item page', () => {
	let workflow: ItemDetailWorkflow;

	beforeEach(async () => {
		mocks.get.mockReset().mockResolvedValue(item([photo('p1', true), photo('p2')]));
		mocks.getAttachmentBlob
			.mockReset()
			.mockResolvedValue(new Blob(['jpeg bytes'], { type: 'image/png' }));
		uiStore.clearAllToasts();
		workflow = new ItemDetailWorkflow();
		await workflow.load('i1');
	});

	it("opens the editor on the photo's original file, named by its title", async () => {
		expect(workflow.cropStatus).toBe('idle');

		const started = workflow.startCrop('p2');
		expect(workflow.cropStatus).toBe('loading');
		await started;

		expect(mocks.getAttachmentBlob).toHaveBeenCalledWith('i1', 'p2');
		expect(workflow.cropStatus).toBe('editing');
		expect(workflow.cropPhotoId).toBe('p2');
		expect(workflow.cropFile?.name).toBe('p2.jpg');
		expect(workflow.cropFile?.type).toBe('image/png');
		expect(await workflow.cropFile?.text()).toBe('jpeg bytes');
	});

	it('says so and stays closed when the photo cannot be fetched', async () => {
		mocks.getAttachmentBlob.mockRejectedValue(new ApiError(502, 'Bad gateway'));

		await workflow.startCrop('p1');

		expect(workflow.cropStatus).toBe('idle');
		expect(workflow.cropFile).toBeNull();
		expect(uiStore.toasts.at(-1)).toMatchObject({
			type: 'error',
			message: "Couldn't open the photo. Try again.",
		});
	});

	it('does not open the editor when left while the photo was still coming', async () => {
		let arrive: (blob: Blob) => void = () => {};
		mocks.getAttachmentBlob.mockReturnValue(new Promise<Blob>((resolve) => (arrive = resolve)));

		const started = workflow.startCrop('p1');
		workflow.cancelCrop();
		arrive(new Blob(['x'], { type: 'image/jpeg' }));
		await started;

		expect(workflow.cropStatus).toBe('idle');
		expect(workflow.cropFile).toBeNull();
	});

	it('edits one photo at a time', async () => {
		await workflow.startCrop('p1');
		await workflow.startCrop('p2');

		expect(workflow.cropPhotoId).toBe('p1');
		expect(mocks.getAttachmentBlob).toHaveBeenCalledTimes(1);
	});

	it('closes the editor on Save and is saving until the copy replaced the photo', async () => {
		let uploaded: () => void = () => {};
		mocks.uploadAttachment.mockReset().mockImplementation(
			() =>
				new Promise((resolve) => {
					uploaded = () => {
						mocks.get.mockResolvedValue(item([photo('p1', true), photo('p2'), photo('p9')]));
						resolve({});
					};
				})
		);
		mocks.setPrimaryAttachment.mockReset().mockResolvedValue({});
		mocks.deleteAttachment.mockReset().mockResolvedValue(undefined);
		await workflow.startCrop('p1');

		const saved = workflow.saveCrop(jpeg('p1.jpg'));
		expect(workflow.cropFile).toBeNull();
		expect(workflow.cropStatus).toBe('saving');
		uploaded();

		expect(await saved).toBe('p9');
		expect(mocks.deleteAttachment).toHaveBeenCalledWith('i1', 'p1');
		expect(workflow.cropStatus).toBe('idle');
	});
});
