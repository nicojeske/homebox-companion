import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	update: vi.fn(),
	list: vi.fn(),
	config: vi.fn(),
	fill: vi.fn(),
	thumb: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({
	items: { get: mocks.get, update: mocks.update, getThumbnail: mocks.thumb },
}));
vi.mock('$lib/api/tags', () => ({
	tags: { list: vi.fn().mockResolvedValue([]), create: vi.fn() },
}));
vi.mock('$lib/api/settings', () => ({
	customFields: { list: mocks.list },
	getConfig: mocks.config,
}));
vi.mock('$lib/api/itemFill', () => ({ itemFill: { fromPhotos: mocks.fill } }));

import { FIELD_LABEL, FIELD_LINE } from '$lib/components/partStyles';
import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
import FillFromPhotosLink from './FillFromPhotosLink.svelte';
import ItemCard from './ItemCard.svelte';
import ItemDetails from './ItemDetails.svelte';

const ITEM = {
	id: 'i1',
	name: 'Cordless drill',
	description: '',
	quantity: 1,
	assetId: null,
	insured: false,
	archived: false,
	manufacturer: 'Makita',
	modelNumber: null,
	serialNumber: null,
	purchasePrice: 0,
	purchaseFrom: null,
	notes: null,
	parent: null,
	tags: [],
	fields: [],
	attachments: [
		{
			id: 'p1',
			title: 'p1',
			type: 'photo',
			primary: true,
			mimeType: 'image/jpeg',
			createdAt: null,
		},
		{
			id: 'p2',
			title: 'p2',
			type: 'photo',
			primary: false,
			mimeType: 'image/jpeg',
			createdAt: null,
		},
	],
	thumbnailId: 'p1',
	path: [],
	createdAt: null,
	updatedAt: null,
};

const NONE = {
	description: null,
	manufacturer: null,
	modelNumber: null,
	serialNumber: null,
	purchasePrice: null,
	purchaseFrom: null,
	notes: null,
	tags: [],
};
const NO_REPLACEMENTS = { name: null, manufacturer: null, modelNumber: null, description: null };

/** The link (under the card on the page) and the Details its pills land on. */
async function renderDetails() {
	await itemDetailWorkflow.load('i1');
	render(FillFromPhotosLink, { item: itemDetailWorkflow.item! });
	return render(ItemDetails, { item: itemDetailWorkflow.item! });
}

const LINK = 'Suggest from photos';

describe('Suggest from photos', () => {
	beforeEach(() => {
		itemDetailWorkflow.reset();
		mocks.get.mockReset().mockResolvedValue(ITEM);
		mocks.update.mockReset().mockResolvedValue({});
		mocks.list.mockReset().mockResolvedValue([]);
		mocks.config.mockReset().mockResolvedValue({ llm_configured: true });
		mocks.fill.mockReset();
		mocks.thumb.mockReset().mockResolvedValue({ url: 'blob:x', revoke: vi.fn() });
	});

	it('is hidden without photos', async () => {
		mocks.get.mockResolvedValue({ ...ITEM, attachments: [] });
		await renderDetails();
		expect(screen.queryByText(LINK)).not.toBeInTheDocument();
	});

	it('stays available when every fillable field is filled (replacements need no empty field)', async () => {
		mocks.get.mockResolvedValue({
			...ITEM,
			description: 'd',
			modelNumber: 'm',
			serialNumber: 's',
			purchasePrice: 4,
			purchaseFrom: 'f',
			notes: 'n',
			tags: [{ id: 't', name: 'Tools' }],
		});
		await renderDetails();
		expect(screen.getByRole('button', { name: LINK })).toBeInTheDocument();
	});

	it('is disabled with the reason when AI is not set up', async () => {
		mocks.config.mockResolvedValue({ llm_configured: false });
		await renderDetails();

		expect(await screen.findByText(/AI is not set up/)).toBeInTheDocument();
		expect(screen.getByRole('button', { name: LINK })).toBeDisabled();
	});

	it('shows progress, then a line per suggested field; use saves like an inline check', async () => {
		let resolve!: (value: unknown) => void;
		mocks.fill.mockReturnValue(new Promise((r) => (resolve = r)));
		await renderDetails();

		await fireEvent.click(screen.getByRole('button', { name: LINK }));
		expect(screen.getByText(/Looking at 2 photos…/)).toBeInTheDocument();
		expect(mocks.fill).toHaveBeenCalledWith('i1', expect.anything());

		resolve({
			photoCount: 2,
			replacements: NO_REPLACEMENTS,
			suggestions: { ...NONE, modelNumber: 'DTD153Z', purchasePrice: 59.9 },
		});
		const use = await screen.findByRole('button', { name: 'Use AI value for Model: DTD153Z' });
		expect(screen.getAllByText('AI', { selector: 'span' })).toHaveLength(2);
		// Each suggested field has its own line, outside the "+ Field" group.
		expect(screen.queryByRole('button', { name: 'Add Model' })).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Add Price' })).not.toBeInTheDocument();
		const line = screen.getByRole('group', { name: 'Suggestion for Model' });
		expect(line).toHaveClass(...FIELD_LINE.split(' '));
		expect(within(line).getByText('Model')).toHaveClass(...FIELD_LABEL.split(' '));
		// From 1024px a suggestion line spans both columns: the value needs room beside AI, use and x.
		expect(line).toHaveClass('lg:col-span-2');
		expect(within(line).getByText('DTD153Z')).toHaveClass('line-clamp-2');
		expect(within(line).getByText('DTD153Z')).not.toHaveClass('truncate');
		const empty = screen.getByRole('list', { name: 'Empty fields' });
		expect(within(empty).queryByRole('button', { name: /AI value/ })).not.toBeInTheDocument();

		await fireEvent.click(use);
		await waitFor(() =>
			expect(mocks.update).toHaveBeenCalledWith('i1', { modelNumber: 'DTD153Z' })
		);
		await waitFor(() =>
			expect(
				screen.queryByRole('button', { name: 'Use AI value for Model: DTD153Z' })
			).not.toBeInTheDocument()
		);
		// The other pill is untouched.
		expect(
			screen.getByRole('button', { name: 'Use AI value for Price: 59.90' })
		).toBeInTheDocument();
	});

	it('dismisses a pill with x without writing', async () => {
		mocks.fill.mockResolvedValue({
			photoCount: 2,
			replacements: NO_REPLACEMENTS,
			suggestions: { ...NONE, notes: 'Two batteries' },
		});
		await renderDetails();
		await fireEvent.click(screen.getByRole('button', { name: LINK }));

		await fireEvent.click(
			await screen.findByRole('button', { name: 'Dismiss AI value for Notes' })
		);

		expect(screen.queryByText('Two batteries')).not.toBeInTheDocument();
		expect(screen.queryByRole('group', { name: 'Suggestion for Notes' })).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Add Notes' })).toBeInTheDocument();
		expect(mocks.update).not.toHaveBeenCalled();
	});

	it('says "Nothing new found" when the AI offers nothing', async () => {
		mocks.fill.mockResolvedValue({
			photoCount: 2,
			replacements: NO_REPLACEMENTS,
			suggestions: NONE,
		});
		await renderDetails();
		await fireEvent.click(screen.getByRole('button', { name: LINK }));

		expect(await screen.findByText('Nothing new found')).toBeInTheDocument();
	});

	it('offers suggested Tags as "+ Tag" chips that can be dismissed', async () => {
		mocks.fill.mockResolvedValue({
			photoCount: 2,
			replacements: NO_REPLACEMENTS,
			suggestions: { ...NONE, tags: ['Power Tools', 'Garage'] },
		});
		await renderDetails();
		await fireEvent.click(screen.getByRole('button', { name: LINK }));

		expect(await screen.findByRole('button', { name: 'Power Tools' })).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Dismiss suggested tag Garage' }));
		expect(screen.queryByRole('button', { name: 'Garage' })).not.toBeInTheDocument();
	});

	it('keeps the link with an error when the call fails', async () => {
		mocks.fill.mockRejectedValue(new Error('boom'));
		await renderDetails();
		await fireEvent.click(screen.getByRole('button', { name: LINK }));

		expect(await screen.findByRole('alert')).toHaveTextContent('Could not read the photos');
		expect(screen.getByRole('button', { name: LINK })).toBeEnabled();
	});

	it('shows a replacement under the filled row: old struck through, new beside it; Use saves that one field', async () => {
		mocks.fill.mockResolvedValue({
			photoCount: 2,
			replacements: { ...NO_REPLACEMENTS, manufacturer: 'Makita Corp', description: 'A drill' },
			suggestions: { ...NONE, modelNumber: 'DTD153Z' },
		});
		await renderDetails();
		await fireEvent.click(screen.getByRole('button', { name: LINK }));

		const use = await screen.findByRole('button', {
			name: 'Use replacement for Manufacturer: Makita Corp',
		});
		expect(screen.getByText('Makita', { selector: 's' }).tagName).toBe('S'); // the old value, struck through
		expect(screen.getByText('Makita Corp')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: /^Use AI value for Model/ })).toBeInTheDocument(); // suggestion kept
		expect(mocks.update).not.toHaveBeenCalled();

		await fireEvent.click(use);
		await waitFor(() =>
			expect(mocks.update).toHaveBeenCalledWith('i1', { manufacturer: 'Makita Corp' })
		);
		expect(mocks.update).toHaveBeenCalledTimes(1);
	});

	it('shows a Name replacement under the card name and saves it with Use', async () => {
		mocks.fill.mockResolvedValue({
			photoCount: 2,
			replacements: { ...NO_REPLACEMENTS, name: 'Makita drill' },
			suggestions: NONE,
		});
		await itemDetailWorkflow.load('i1');
		render(FillFromPhotosLink, { item: itemDetailWorkflow.item! });
		render(ItemCard, { item: itemDetailWorkflow.item!, photoUrl: null });
		await fireEvent.click(screen.getByRole('button', { name: LINK }));

		await fireEvent.click(
			await screen.findByRole('button', { name: 'Use replacement for Name: Makita drill' })
		);
		await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('i1', { name: 'Makita drill' }));
	});

	it('dismisses a replacement without writing', async () => {
		mocks.fill.mockResolvedValue({
			photoCount: 2,
			replacements: { ...NO_REPLACEMENTS, manufacturer: 'Makita Corp' },
			suggestions: NONE,
		});
		await renderDetails();
		await fireEvent.click(screen.getByRole('button', { name: LINK }));
		await fireEvent.click(
			await screen.findByRole('button', { name: 'Dismiss replacement for Manufacturer' })
		);
		expect(screen.queryByText('Makita Corp')).not.toBeInTheDocument();
		expect(mocks.update).not.toHaveBeenCalled();
	});
});
