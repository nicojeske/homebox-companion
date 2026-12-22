import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	uploadAttachment: vi.fn(),
	setPrimaryAttachment: vi.fn(),
	deleteAttachment: vi.fn(),
	getThumbnail: vi.fn(),
	device: { isTouch: false, isMouse: true },
	photoFile: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({ items: mocks }));
vi.mock('$lib/api', () => ({ items: mocks }));
vi.mock('$lib/api/settings', () => ({ customFields: { list: vi.fn().mockResolvedValue([]) } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$lib/stores/device.svelte', () => ({ device: mocks.device }));
vi.mock('./photoFile', () => ({ photoFile: mocks.photoFile }));
vi.mock('$lib/components/photo-edit/CropRotateEditor.svelte', async () => ({
	default: (await import('./tests/CropRotateEditorStub.svelte')).default,
}));

import { ApiError } from '$lib/api/client';
import { locationStore } from '$lib/stores/locations.svelte';
import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
import ItemCard from './ItemCard.svelte';

const photo = (id: string, primary = false) => ({
	id,
	title: `${id}.jpg`,
	type: 'photo',
	primary,
	mimeType: 'image/jpeg',
	createdAt: null,
});

function item(attachments: ReturnType<typeof photo>[]) {
	return {
		id: 'i1',
		name: 'Cordless drill',
		description: null,
		quantity: 1,
		assetId: null,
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
		attachments,
		thumbnailId: null,
		path: [],
		createdAt: null,
		updatedAt: null,
	};
}

const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

async function renderCard(attachments: ReturnType<typeof photo>[]) {
	mocks.get.mockResolvedValue(item(attachments));
	await itemDetailWorkflow.load('i1');
	return render(ItemCard, { item: itemDetailWorkflow.item!, photoUrl: null });
}

function strip() {
	return screen.getByRole('list', { name: 'Photos' });
}

describe('the photo strip on the item card', () => {
	beforeEach(() => {
		itemDetailWorkflow.reset();
		for (const mock of Object.values(mocks)) if ('mockReset' in mock) mock.mockReset();
		Object.assign(mocks.device, { isTouch: false, isMouse: true });
		mocks.getThumbnail.mockImplementation(async (_item: string, id: string) => ({
			url: `blob:${id}`,
			revoke: () => {},
		}));
		mocks.uploadAttachment.mockResolvedValue({});
		mocks.setPrimaryAttachment.mockResolvedValue({});
		mocks.deleteAttachment.mockResolvedValue({});
		mocks.photoFile.mockImplementation(async (_item: string, ref: { title: string }) =>
			jpeg(ref.title)
		);
	});

	it('shows every photo with the primary first and marked, then the + tile', async () => {
		await renderCard([photo('p1'), photo('p2', true), photo('p3')]);

		const tiles = within(strip()).getAllByRole('button');
		expect(tiles.map((t) => t.getAttribute('aria-label'))).toEqual([
			'View photo 1 of 3 (primary)',
			'View photo 2 of 3',
			'View photo 3 of 3',
			'Add a photo',
		]);
		expect(within(tiles[0]).getByTitle('Primary photo')).toBeInTheDocument();
	});

	it('adds a chosen photo and shows it without a page reload', async () => {
		const { container, rerender } = await renderCard([photo('p1', true)]);
		mocks.get.mockResolvedValue(item([photo('p1', true), photo('p2')]));

		const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
		await fireEvent.change(input, { target: { files: [jpeg('serial.jpg')] } });

		// The page passes the workflow's item, reloaded after the upload.
		await waitFor(() => expect(itemDetailWorkflow.item?.attachments).toHaveLength(2));
		await rerender({ item: itemDetailWorkflow.item!, photoUrl: null });
		expect(within(strip()).getAllByRole('button')).toHaveLength(3);
		expect(mocks.uploadAttachment).toHaveBeenCalledWith('i1', expect.any(File));
	});

	it('offers Camera and Gallery in the strip on touch', async () => {
		Object.assign(mocks.device, { isTouch: true, isMouse: false });
		await renderCard([photo('p1', true)]);
		expect(within(strip()).getByRole('button', { name: 'Camera' })).toBeInTheDocument();
		expect(within(strip()).getByRole('button', { name: 'Gallery' })).toBeInTheDocument();
	});

	it('adds a photo dropped on the card', async () => {
		await renderCard([]);
		const card = screen.getByRole('article');

		await fireEvent.drop(card, {
			dataTransfer: { files: [jpeg('dropped.jpg')], types: ['Files'] },
		});

		await waitFor(() => expect(mocks.uploadAttachment).toHaveBeenCalledTimes(1));
		expect(mocks.uploadAttachment.mock.calls[0][1].name).toBe('dropped.jpg');
	});

	it('adds a pasted image', async () => {
		await renderCard([]);
		const pasted = jpeg('image.png');

		await fireEvent.paste(window, {
			clipboardData: { items: [{ kind: 'file', getAsFile: () => pasted }] },
		});

		await waitFor(() => expect(mocks.uploadAttachment).toHaveBeenCalledWith('i1', pasted));
	});

	it('shows an upload error on the strip', async () => {
		const { container } = await renderCard([]);
		mocks.uploadAttachment.mockRejectedValue(
			new ApiError(413, 'File too large. Maximum size is 20MB')
		);

		const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
		await fireEvent.change(input, { target: { files: [jpeg('huge.jpg')] } });

		expect(await screen.findByRole('alert')).toHaveTextContent(
			'File too large. Maximum size is 20MB'
		);
	});

	it('sets a photo as primary and deletes one from the viewer', async () => {
		await renderCard([photo('p1', true), photo('p2')]);

		await fireEvent.click(screen.getByRole('button', { name: 'View photo 2 of 2' }));
		const viewer = screen.getByRole('dialog');
		await fireEvent.click(within(viewer).getByRole('button', { name: 'Set as primary photo' }));
		await waitFor(() => expect(mocks.setPrimaryAttachment).toHaveBeenCalledWith('i1', 'p2', true));

		await fireEvent.click(within(viewer).getByRole('button', { name: 'Delete photo' }));
		await waitFor(() => expect(mocks.deleteAttachment).toHaveBeenCalledWith('i1', 'p2'));
	});
});

describe('the empty card photo', () => {
	beforeEach(() => {
		itemDetailWorkflow.reset();
		mocks.uploadAttachment.mockReset().mockResolvedValue({});
	});

	it('offers Camera and Gallery on touch', async () => {
		Object.assign(mocks.device, { isTouch: true, isMouse: false });
		await renderCard([]);

		await fireEvent.click(screen.getByRole('button', { name: 'Add a photo' }));

		const sheet = screen.getByRole('dialog', { name: 'Add a photo' });
		expect(within(sheet).getByRole('button', { name: 'Camera' })).toBeInTheDocument();
		expect(within(sheet).getByRole('button', { name: 'Gallery' })).toBeInTheDocument();
		const gallery = sheet.parentElement!.querySelector<HTMLInputElement>('input[multiple]')!;
		await fireEvent.change(gallery, { target: { files: [jpeg('shelf.jpg')] } });

		await waitFor(() => expect(mocks.uploadAttachment).toHaveBeenCalledTimes(1));
		expect(screen.queryByRole('dialog', { name: 'Add a photo' })).toBeNull();
	});

	it('opens the file picker straight away on mouse', async () => {
		Object.assign(mocks.device, { isTouch: false, isMouse: true });
		const { container } = await renderCard([]);
		const picker = container.querySelector<HTMLInputElement>('input[type="file"]')!;
		const click = vi.spyOn(picker, 'click').mockImplementation(() => {});

		// The card photo comes before the strip's own + tile.
		await fireEvent.click(screen.getAllByRole('button', { name: 'Add a photo' })[0]);

		expect(click).toHaveBeenCalled();
		expect(screen.queryByRole('dialog', { name: 'Add a photo' })).toBeNull();
	});
});

describe('Crop & rotate in the photo viewer', () => {
	beforeEach(() => {
		itemDetailWorkflow.reset();
		Object.assign(mocks.device, { isTouch: true, isMouse: false });
		mocks.getThumbnail.mockImplementation(async (_item: string, id: string) => ({
			url: `blob:${id}`,
			revoke: () => {},
		}));
		mocks.photoFile
			.mockReset()
			.mockImplementation(async (_item: string, ref: { title: string }) => jpeg(ref.title));
		mocks.uploadAttachment.mockReset().mockImplementation(async () => {
			mocks.get.mockResolvedValue(item([photo('p1', true), photo('p2'), photo('p9')]));
			return {};
		});
		mocks.setPrimaryAttachment.mockReset().mockResolvedValue({});
		mocks.deleteAttachment.mockReset().mockImplementation(async () => {
			mocks.get.mockResolvedValue(item([photo('p9', true), photo('p2')]));
			return {};
		});
	});

	it('opens the editor on the viewed photo and Save swaps it for the edited copy', async () => {
		const { rerender } = await renderCard([photo('p1', true), photo('p2')]);
		await fireEvent.click(screen.getByRole('button', { name: 'View photo 1 of 2 (primary)' }));
		const viewer = screen.getByRole('dialog', { name: 'Photo 1 of 2' });

		await fireEvent.click(within(viewer).getByRole('button', { name: 'Crop & rotate' }));

		const editor = await screen.findByRole('dialog', { name: 'Crop & rotate editor' });
		expect(mocks.photoFile).toHaveBeenCalledWith('i1', expect.objectContaining({ id: 'p1' }));
		expect(editor).toHaveAttribute('data-file', 'p1.jpg');

		await fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));

		await waitFor(() => expect(mocks.deleteAttachment).toHaveBeenCalledWith('i1', 'p1'));
		expect(mocks.uploadAttachment).toHaveBeenCalledWith('i1', expect.any(File));
		expect(await mocks.uploadAttachment.mock.calls[0][1].text()).toBe('edited');
		expect(mocks.setPrimaryAttachment).toHaveBeenCalledWith('i1', 'p9', true);
		expect(screen.queryByRole('dialog', { name: 'Crop & rotate editor' })).toBeNull();

		// The viewer goes on with the copy.
		await waitFor(() => expect(itemDetailWorkflow.photoReplacing).toBe(false));
		await rerender({ item: itemDetailWorkflow.item!, photoUrl: null });
		expect(screen.getByRole('dialog', { name: 'Photo 1 of 2' })).toBeInTheDocument();
		expect(screen.getByRole('img', { name: 'p9.jpg' })).toBeInTheDocument();
	});

	it('shows the viewer busy while the copy is saved, with no second edit', async () => {
		let finish: () => void = () => {};
		mocks.uploadAttachment.mockImplementationOnce(
			() =>
				new Promise<unknown>((resolve) => {
					finish = () => resolve({});
				})
		);
		await renderCard([photo('p1', true), photo('p2')]);
		await fireEvent.click(screen.getByRole('button', { name: 'View photo 2 of 2' }));
		const viewer = screen.getByRole('dialog', { name: 'Photo 2 of 2' });
		await fireEvent.click(within(viewer).getByRole('button', { name: 'Crop & rotate' }));
		const editor = await screen.findByRole('dialog', { name: 'Crop & rotate editor' });
		await fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));

		expect(await within(viewer).findByText('Saving the edited photo…')).toBeInTheDocument();
		const crop = within(viewer).getByRole('button', { name: 'Crop & rotate' });
		expect(crop).toBeDisabled();
		expect(crop).toHaveAttribute('aria-busy', 'true');

		finish();
		await waitFor(() => expect(itemDetailWorkflow.photoReplacing).toBe(false));
	});

	it('leaves Esc to the editor while it is open', async () => {
		await renderCard([photo('p1', true)]);
		await fireEvent.click(screen.getByRole('button', { name: 'View photo 1 of 1 (primary)' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Crop & rotate' }));
		await screen.findByRole('dialog', { name: 'Crop & rotate editor' });

		await fireEvent.keyDown(window, { key: 'Escape' });

		expect(screen.getByRole('dialog', { name: 'Photo 1 of 1' })).toBeInTheDocument();
	});

	it('Cancel leaves the photo as it is', async () => {
		await renderCard([photo('p1', true)]);
		await fireEvent.click(screen.getByRole('button', { name: 'View photo 1 of 1 (primary)' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Crop & rotate' }));
		const editor = await screen.findByRole('dialog', { name: 'Crop & rotate editor' });

		await fireEvent.click(within(editor).getByRole('button', { name: 'Cancel' }));

		expect(screen.queryByRole('dialog', { name: 'Crop & rotate editor' })).toBeNull();
		expect(screen.getByRole('dialog', { name: 'Photo 1 of 1' })).toBeInTheDocument();
		expect(mocks.uploadAttachment).not.toHaveBeenCalled();
	});
});

describe('the location path on the item card', () => {
	beforeEach(() => {
		itemDetailWorkflow.reset();
		locationStore.clear();
	});

	const cardFor = (over: Record<string, unknown>) =>
		render(ItemCard, { item: { ...item([]), ...over } as never, photoUrl: null });

	it('links each location segment to its page', () => {
		cardFor({
			path: [
				{ id: 'garage', name: 'Garage' },
				{ id: 'shelf-b', name: 'Shelf B' },
			],
			parent: { id: 'shelf-b', name: 'Shelf B', isLocation: true },
		});
		const nav = screen.getByRole('navigation', { name: 'Location' });
		expect(within(nav).getByRole('link', { name: 'Garage' })).toHaveAttribute(
			'href',
			'/locations/garage'
		);
		expect(within(nav).getByRole('link', { name: 'Shelf B' })).toHaveAttribute(
			'href',
			'/locations/shelf-b'
		);
	});

	it('leaves a container item in the path as plain text, there is no page for it', () => {
		locationStore.setFlatList([
			{ id: 'garage', name: 'Garage', description: '', children: [] },
		] as never);
		cardFor({
			path: [
				{ id: 'garage', name: 'Garage' },
				{ id: 'box', name: 'Toolbox' },
			],
			parent: { id: 'box', name: 'Toolbox', isLocation: false },
		});
		const nav = screen.getByRole('navigation', { name: 'Location' });
		expect(within(nav).getByRole('link', { name: 'Garage' })).toHaveAttribute(
			'href',
			'/locations/garage'
		);
		expect(within(nav).queryByRole('link', { name: 'Toolbox' })).toBeNull();
		expect(within(nav).getByText('Toolbox')).toBeInTheDocument();
	});
});

describe('the Photo fix replacement on the item card', () => {
	const offer = (inBlock: boolean) => {
		const flow = itemDetailWorkflow as unknown as Record<string, unknown>;
		flow._fillReplacements = { name: 'USB-C Kabel 2m' };
		flow._fillStatus = 'done';
		flow._fillInBlock = inBlock;
	};

	beforeEach(() => itemDetailWorkflow.reset());

	it('shows the offer under the name when the fix was started from the link', async () => {
		await renderCard([]);
		offer(false);
		expect(await screen.findByLabelText(/Use replacement for Name/)).toBeInTheDocument();
	});

	it('leaves the offer to the Needs a look block when the fix was started there', async () => {
		await renderCard([]);
		offer(true);
		await Promise.resolve();
		expect(screen.queryByLabelText(/Use replacement for Name/)).toBeNull();
	});
});
