import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn(), list: vi.fn() }));
vi.mock('$lib/api/items', () => ({ items: { get: mocks.get, update: mocks.update } }));
vi.mock('$lib/api/settings', () => ({ customFields: { list: mocks.list } }));

import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
import ItemDetails from './ItemDetails.svelte';

const ITEM = {
	id: 'i1',
	name: 'Cordless drill',
	description: 'Blue case\nwith two batteries',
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
	tags: [{ id: 't1', name: 'Power tools' }],
	fields: [{ name: 'Lent to', type: 'text', textValue: 'Jonas' }],
	attachments: [],
	thumbnailId: null,
	path: [],
	createdAt: null,
	updatedAt: null,
};

async function renderDetails() {
	await itemDetailWorkflow.load('i1');
	return render(ItemDetails, { item: itemDetailWorkflow.item! });
}

describe('ItemDetails', () => {
	beforeEach(() => {
		itemDetailWorkflow.reset();
		mocks.get.mockReset().mockResolvedValue(ITEM);
		mocks.update.mockReset().mockResolvedValue({});
		mocks.list.mockReset().mockResolvedValue([]);
	});

	it('shows the tags, the filled fields as rows and the empty ones as "+" chips', async () => {
		await renderDetails();

		expect(screen.getByText('Power tools')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Edit Manufacturer: Makita' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Add Model' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Add Barcode' })).toBeInTheDocument();
		expect(screen.queryByText('Lent to')).not.toBeInTheDocument();
		expect(screen.queryByText('Jonas')).not.toBeInTheDocument();
	});

	it('saves a row with Enter through the update path', async () => {
		await renderDetails();
		await fireEvent.click(screen.getByRole('button', { name: 'Edit Manufacturer: Makita' }));

		const input = screen.getByRole('textbox', { name: 'Manufacturer' });
		await fireEvent.input(input, { target: { value: 'Bosch' } });
		await fireEvent.keyDown(input, { key: 'Enter' });

		await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('i1', { manufacturer: 'Bosch' }));
	});

	it('cancels with Esc without writing', async () => {
		await renderDetails();
		await fireEvent.click(screen.getByRole('button', { name: 'Add Model' }));

		const input = screen.getByRole('textbox', { name: 'Model' });
		await fireEvent.input(input, { target: { value: 'DTD153Z' } });
		await fireEvent.keyDown(input, { key: 'Escape' });

		expect(screen.queryByRole('textbox', { name: 'Model' })).not.toBeInTheDocument();
		expect(mocks.update).not.toHaveBeenCalled();
	});

	it('keeps Enter for new lines in a multi-line field and saves on Ctrl+Enter', async () => {
		await renderDetails();
		await fireEvent.click(screen.getByRole('button', { name: /^Edit Description/ }));

		const area = screen.getByRole('textbox', { name: 'Description' });
		await fireEvent.keyDown(area, { key: 'Enter' });
		expect(mocks.update).not.toHaveBeenCalled();

		await fireEvent.input(area, { target: { value: 'Blue case' } });
		await fireEvent.keyDown(area, { key: 'Enter', ctrlKey: true });
		await waitFor(() =>
			expect(mocks.update).toHaveBeenCalledWith('i1', { description: 'Blue case' })
		);
	});

	it('opens one row at a time', async () => {
		await renderDetails();
		await fireEvent.click(screen.getByRole('button', { name: 'Add Model' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Add Serial' }));

		expect(screen.queryByRole('textbox', { name: 'Model' })).not.toBeInTheDocument();
		expect(screen.getByRole('textbox', { name: 'Serial' })).toBeInTheDocument();
	});

	it('refuses an invalid Barcode on the row', async () => {
		await renderDetails();
		await fireEvent.click(screen.getByRole('button', { name: 'Add Barcode' }));

		const input = screen.getByRole('textbox', { name: 'Barcode' });
		await fireEvent.input(input, { target: { value: '12345' } });
		await fireEvent.keyDown(input, { key: 'Enter' });

		expect(await screen.findByRole('alert')).toHaveTextContent(/not a product barcode/i);
		expect(input).toHaveAttribute('aria-invalid', 'true');
		expect(mocks.update).not.toHaveBeenCalled();
	});
});
