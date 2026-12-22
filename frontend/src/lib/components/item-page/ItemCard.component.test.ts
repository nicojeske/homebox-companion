import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	uploadAttachment: vi.fn(),
	setPrimaryAttachment: vi.fn(),
	deleteAttachment: vi.fn(),
	getThumbnail: vi.fn(),
	device: { isTouch: false, isMouse: true },
}));
vi.mock('$lib/api/items', () => ({ items: mocks }));
vi.mock('$lib/api', () => ({ items: mocks }));
vi.mock('$lib/api/settings', () => ({ customFields: { list: vi.fn().mockResolvedValue([]) } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$lib/stores/device.svelte', () => ({ device: mocks.device }));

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
